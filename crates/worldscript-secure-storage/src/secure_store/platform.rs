//! The real platform secure store behind the sealed [`SecretStore`](super::SecretStore) boundary
//! (§8.2.2, §8.2.5), compiled only with the `platform-keystore` feature: macOS Keychain, Windows
//! Credential Manager, and on Linux the Secret Service only (over libdbus with DH encryption).
//!
//! Each OS backend is wired directly to its native crate with no in-memory or kernel-keyring
//! fallback (§8.2). The version-1 item bound is enforced by the boundary itself, so an oversized
//! write never reaches the OS store.

#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
compile_error!(
    "platform-keystore supports only Linux (Secret Service), macOS (Keychain) and Windows (Credential Manager)"
);

use zeroize::Zeroizing;

use super::backend::Backend;
use crate::error::KeyProviderError;

/// The production service name every secure-store item lives under.
pub const PRODUCTION_SERVICE: &str = "worldscript-r15";

/// Typed `(service, account)` coordinate so callers cannot transpose the two identifiers.
#[derive(Clone, Copy)]
struct CredentialId<'a> {
    service: &'a str,
    account: &'a str,
}

/// The OS secure store for one service name.
pub struct PlatformSecretStore {
    service: String,
}

impl PlatformSecretStore {
    /// The store for [`PRODUCTION_SERVICE`].
    pub fn production() -> Self {
        PlatformSecretStore {
            service: PRODUCTION_SERVICE.to_owned(),
        }
    }

    /// A store under another service name, for isolated evidence runs. The name must be non-empty
    /// and must not be the production service.
    pub fn with_service(service: &str) -> Result<Self, KeyProviderError> {
        if service.is_empty() || service == PRODUCTION_SERVICE {
            return Err(KeyProviderError::SecureAnchorUnavailable);
        }
        Ok(PlatformSecretStore {
            service: service.to_owned(),
        })
    }

    fn credential_id<'a>(&'a self, account: &'a str) -> CredentialId<'a> {
        CredentialId {
            service: &self.service,
            account,
        }
    }
}

impl Backend for PlatformSecretStore {
    fn load(&self, account: &str) -> Result<Option<Zeroizing<Vec<u8>>>, KeyProviderError> {
        os_backend::load(self.credential_id(account))
    }

    fn store(&self, account: &str, secret: &[u8]) -> Result<(), KeyProviderError> {
        os_backend::store(self.credential_id(account), secret)
    }

    fn remove(&self, account: &str) -> Result<(), KeyProviderError> {
        os_backend::remove(self.credential_id(account))
    }
}

#[cfg(target_os = "linux")]
mod os_backend {
    use std::collections::HashMap;

    use dbus_secret_service::{EncryptionType, Item, SecretService};
    use zeroize::Zeroizing;

    use super::CredentialId;
    use crate::error::KeyProviderError;

    const TARGET_DEFAULT: &str = "default";
    const CONTENT_TYPE: &str = "text/plain";

    fn connect() -> Result<SecretService, KeyProviderError> {
        // QNBS-v3: DH-encrypted Secret Service session only — never EncryptionType::Plain.
        SecretService::connect(EncryptionType::Dh)
            .map_err(|_| KeyProviderError::SecureAnchorUnavailable)
    }

    fn search_attributes(id: CredentialId<'_>) -> HashMap<&str, &str> {
        HashMap::from([
            ("service", id.service),
            ("username", id.account),
            ("target", TARGET_DEFAULT),
        ])
    }

    fn find_unique<'a>(
        ss: &'a SecretService,
        id: CredentialId<'_>,
    ) -> Result<Option<Item<'a>>, KeyProviderError> {
        let search = ss
            .search_items(search_attributes(id))
            .map_err(|_| KeyProviderError::SecureAnchorUnavailable)?;
        let count = search.unlocked.len() + search.locked.len();
        if count == 0 {
            return Ok(None);
        }
        if count > 1 {
            return Err(KeyProviderError::Unavailable);
        }
        if let Some(item) = search.unlocked.into_iter().next() {
            return Ok(Some(item));
        }
        let item = search
            .locked
            .into_iter()
            .next()
            .ok_or(KeyProviderError::Unavailable)?;
        item.unlock()
            .map_err(|_| KeyProviderError::SecureAnchorUnavailable)?;
        Ok(Some(item))
    }

    pub(super) fn load(
        id: CredentialId<'_>,
    ) -> Result<Option<Zeroizing<Vec<u8>>>, KeyProviderError> {
        let ss = connect()?;
        let Some(item) = find_unique(&ss, id)? else {
            return Ok(None);
        };
        let bytes = item
            .get_secret()
            .map_err(|_| KeyProviderError::SecureAnchorUnavailable)?;
        Ok(Some(Zeroizing::new(bytes)))
    }

    pub(super) fn store(id: CredentialId<'_>, secret: &[u8]) -> Result<(), KeyProviderError> {
        let ss = connect()?;
        if let Some(item) = find_unique(&ss, id)? {
            return item
                .set_secret(secret, CONTENT_TYPE)
                .map_err(|_| KeyProviderError::SecureAnchorUnavailable);
        }
        let collection = ss
            .get_default_collection()
            .map_err(|_| KeyProviderError::SecureAnchorUnavailable)?;
        if collection
            .is_locked()
            .map_err(|_| KeyProviderError::SecureAnchorUnavailable)?
        {
            collection
                .unlock()
                .map_err(|_| KeyProviderError::SecureAnchorUnavailable)?;
        }
        let mut attrs = search_attributes(id);
        attrs.insert("application", "worldscript-secure-storage");
        let label = format!("{}@{}", id.account, id.service);
        collection
            .create_item(&label, attrs, secret, true, CONTENT_TYPE)
            .map_err(|_| KeyProviderError::SecureAnchorUnavailable)?;
        Ok(())
    }

    pub(super) fn remove(id: CredentialId<'_>) -> Result<(), KeyProviderError> {
        let ss = connect()?;
        let Some(item) = find_unique(&ss, id)? else {
            return Ok(());
        };
        item.delete()
            .map_err(|_| KeyProviderError::SecureAnchorUnavailable)
    }
}

#[cfg(target_os = "macos")]
mod os_backend {
    use security_framework::base::Error;
    use security_framework::item::{ItemClass, ItemSearchOptions};
    use security_framework::os::macos::keychain::{SecKeychain, SecPreferencesDomain};
    use security_framework::os::macos::passwords::find_generic_password;
    use zeroize::Zeroizing;

    use super::CredentialId;
    use crate::error::KeyProviderError;

    const ERR_SEC_ITEM_NOT_FOUND: i32 = -25300;

    fn user_keychain() -> Result<SecKeychain, KeyProviderError> {
        SecKeychain::default_for_domain(SecPreferencesDomain::User)
            .map_err(|_| KeyProviderError::SecureAnchorUnavailable)
    }

    fn validate_id(id: CredentialId<'_>) -> Result<(), KeyProviderError> {
        if id.service.is_empty() || id.account.is_empty() {
            return Err(KeyProviderError::Unavailable);
        }
        Ok(())
    }

    fn is_not_found(err: &Error) -> bool {
        err.code() == ERR_SEC_ITEM_NOT_FOUND
    }

    pub(super) fn load(
        id: CredentialId<'_>,
    ) -> Result<Option<Zeroizing<Vec<u8>>>, KeyProviderError> {
        validate_id(id)?;
        let keychain = user_keychain()?;
        match find_generic_password(Some(&[keychain]), id.service, id.account) {
            Ok((bytes, _)) => Ok(Some(Zeroizing::new(bytes.to_owned()))),
            Err(err) if is_not_found(&err) => Ok(None),
            Err(_) => Err(KeyProviderError::SecureAnchorUnavailable),
        }
    }

    pub(super) fn store(id: CredentialId<'_>, secret: &[u8]) -> Result<(), KeyProviderError> {
        validate_id(id)?;
        user_keychain()?
            .set_generic_password(id.service, id.account, secret)
            .map_err(|_| KeyProviderError::SecureAnchorUnavailable)
    }

    pub(super) fn remove(id: CredentialId<'_>) -> Result<(), KeyProviderError> {
        validate_id(id)?;
        let keychain = user_keychain()?;
        let mut options = ItemSearchOptions::new();
        // QNBS-v3: scope SecItemDelete to the selected user keychain via kSecMatchSearchList while propagating OSStatus via Result.
        options
            .keychains(&[keychain])
            .class(ItemClass::generic_password())
            .service(id.service)
            .account(id.account);
        match options.delete() {
            Ok(()) => Ok(()),
            Err(err) if is_not_found(&err) => Ok(()),
            Err(_) => Err(KeyProviderError::SecureAnchorUnavailable),
        }
    }
}

#[cfg(target_os = "windows")]
mod os_backend {
    use std::iter::once;
    use std::mem::MaybeUninit;
    use std::ptr;

    use windows_sys::Win32::Foundation::{GetLastError, ERROR_NOT_FOUND, FILETIME};
    use windows_sys::Win32::Security::Credentials::{
        CredDeleteW, CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_MAX_CREDENTIAL_BLOB_SIZE,
        CRED_MAX_GENERIC_TARGET_NAME_LENGTH, CRED_MAX_USERNAME_LENGTH, CRED_PERSIST_ENTERPRISE,
        CRED_TYPE_GENERIC,
    };
    use zeroize::{Zeroize, Zeroizing};

    use super::CredentialId;
    use crate::error::KeyProviderError;

    fn to_wstr(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(once(0)).collect()
    }

    fn target_name(id: CredentialId<'_>) -> Result<String, KeyProviderError> {
        if id.service.is_empty() || id.account.is_empty() {
            return Err(KeyProviderError::Unavailable);
        }
        if id.account.len() > CRED_MAX_USERNAME_LENGTH as usize {
            return Err(KeyProviderError::Unavailable);
        }
        // QNBS-v3: preserve keyring 3.6.3 WinCredential::new_with_target(None, service, account) target format ("{account}.{service}") so existing Windows stores stay readable.
        let target = format!("{}.{}", id.account, id.service);
        if target.len() > CRED_MAX_GENERIC_TARGET_NAME_LENGTH as usize {
            return Err(KeyProviderError::Unavailable);
        }
        Ok(target)
    }

    #[allow(unsafe_code)]
    pub(super) fn load(
        id: CredentialId<'_>,
    ) -> Result<Option<Zeroizing<Vec<u8>>>, KeyProviderError> {
        let target = to_wstr(&target_name(id)?);
        let mut cred_ptr: MaybeUninit<*mut CREDENTIALW> = MaybeUninit::uninit();
        // SAFETY: target is NUL-terminated UTF-16; cred_ptr receives an OS-allocated CREDENTIALW on success.
        let ok = unsafe { CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, cred_ptr.as_mut_ptr()) };
        if ok == 0 {
            let code = unsafe { GetLastError() };
            return if code == ERROR_NOT_FOUND {
                Ok(None)
            } else {
                Err(KeyProviderError::SecureAnchorUnavailable)
            };
        }
        // SAFETY: CredReadW returned non-zero, so cred_ptr is initialized and must be freed via CredFree.
        let raw_ptr = unsafe { cred_ptr.assume_init() };
        let result = unsafe {
            let cred = &*raw_ptr;
            let len = cred.CredentialBlobSize as usize;
            let copied = if len == 0 || cred.CredentialBlob.is_null() {
                Zeroizing::new(Vec::new())
            } else {
                let slice = std::slice::from_raw_parts_mut(cred.CredentialBlob, len);
                let out = Zeroizing::new(slice.to_vec());
                slice.zeroize();
                out
            };
            CredFree(raw_ptr.cast());
            copied
        };
        Ok(Some(result))
    }

    #[allow(unsafe_code)]
    pub(super) fn store(id: CredentialId<'_>, secret: &[u8]) -> Result<(), KeyProviderError> {
        if secret.len() > CRED_MAX_CREDENTIAL_BLOB_SIZE as usize {
            return Err(KeyProviderError::Unavailable);
        }
        let mut target = to_wstr(&target_name(id)?);
        let mut username = to_wstr(id.account);
        let mut comment = to_wstr("worldscript-secure-storage");
        let mut blob = Zeroizing::new(secret.to_vec());
        let credential = CREDENTIALW {
            Flags: 0,
            Type: CRED_TYPE_GENERIC,
            TargetName: target.as_mut_ptr(),
            Comment: comment.as_mut_ptr(),
            LastWritten: FILETIME {
                dwLowDateTime: 0,
                dwHighDateTime: 0,
            },
            CredentialBlobSize: blob.len() as u32,
            CredentialBlob: blob.as_mut_ptr(),
            Persist: CRED_PERSIST_ENTERPRISE,
            AttributeCount: 0,
            Attributes: ptr::null_mut(),
            TargetAlias: ptr::null_mut(),
            UserName: username.as_mut_ptr(),
        };
        // SAFETY: all pointers remain valid for the synchronous CredWriteW call; blob is Zeroizing.
        let ok = unsafe { CredWriteW(&credential, 0) };
        if ok == 0 {
            Err(KeyProviderError::SecureAnchorUnavailable)
        } else {
            Ok(())
        }
    }

    #[allow(unsafe_code)]
    pub(super) fn remove(id: CredentialId<'_>) -> Result<(), KeyProviderError> {
        let target = to_wstr(&target_name(id)?);
        // SAFETY: target is NUL-terminated UTF-16.
        let ok = unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) };
        if ok == 0 {
            let code = unsafe { GetLastError() };
            if code == ERROR_NOT_FOUND {
                Ok(())
            } else {
                Err(KeyProviderError::SecureAnchorUnavailable)
            }
        } else {
            Ok(())
        }
    }
}
