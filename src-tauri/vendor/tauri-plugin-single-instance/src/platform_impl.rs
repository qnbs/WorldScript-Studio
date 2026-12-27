// Copyright 2019-2023 Tauri Programme within The Commons Conservancy
// SPDX-License-Identifier: Apache-2.0
// SPDX-License-Identifier: MIT
// Scoped vendor patch for #1571 (RUSTSEC-2026-0724): zbus >= 6.9.0 Linux implementation.

#[cfg(any(
    target_os = "linux",
    target_os = "dragonfly",
    target_os = "freebsd",
    target_os = "netbsd",
    target_os = "openbsd"
))]
mod linux {
    use std::{future::Future, thread};

    use tauri::{
        plugin::{self, TauriPlugin},
        AppHandle, Resource, Runtime,
    };
    use tokio::runtime::{Handle, RuntimeFlavor};
    use zbus::{connection, interface, names::WellKnownName, Connection, ObjectPath};

    #[cfg(feature = "semver")]
    use crate::semver_compat_string;
    use crate::{manage_instance_lock, SingleInstanceCallback};

    fn block_on<F: Future + Send>(future: F) -> F::Output
    where
        F::Output: Send,
    {
        thread::scope(|scope| {
            let thread = scope.spawn(|| tauri::async_runtime::block_on(future));
            block_in_place(|| thread.join())
                .unwrap_or_else(|panic| std::panic::resume_unwind(panic))
        })
    }

    fn block_in_place<T>(f: impl FnOnce() -> T) -> T {
        match Handle::try_current() {
            Ok(handle) if handle.runtime_flavor() == RuntimeFlavor::MultiThread => {
                tokio::task::block_in_place(f)
            }
            _ => f(),
        }
    }

    struct InstanceLock {
        connection: Connection,
        name: WellKnownName<'static>,
    }

    impl Resource for InstanceLock {}

    impl Drop for InstanceLock {
        fn drop(&mut self) {
            let _ = block_on(self.connection.release_name(&self.name));
        }
    }

    struct SingleInstanceDBus<R: Runtime> {
        callback: Box<SingleInstanceCallback<R>>,
        app_handle: AppHandle<R>,
    }

    #[interface(name = "org.SingleInstance.DBus")]
    impl<R: Runtime> SingleInstanceDBus<R> {
        fn execute_callback(&mut self, argv: Vec<String>, cwd: String) {
            block_in_place(|| (self.callback)(&self.app_handle, argv, cwd));
        }
    }

    pub fn init<R: Runtime>(
        callback: Box<SingleInstanceCallback<R>>,
        dbus_id: Option<String>,
    ) -> TauriPlugin<R> {
        plugin::Builder::new("single-instance")
            .setup(move |app, _api| {
                let mut dbus_name = dbus_id.unwrap_or_else(|| app.config().identifier.clone());
                dbus_name.push_str(".SingleInstance");

                #[cfg(feature = "semver")]
                {
                    dbus_name.push('_');
                    dbus_name.push_str(semver_compat_string(&app.package_info().version).as_str());
                }

                let mut dbus_path = dbus_name.replace('.', "/").replace('-', "_");
                if !dbus_path.starts_with('/') {
                    dbus_path = format!("/{dbus_path}");
                }

                let name = WellKnownName::try_from(dbus_name)?;
                let path = ObjectPath::try_from(dbus_path)?;

                let single_instance_dbus = SingleInstanceDBus {
                    callback,
                    app_handle: app.clone(),
                };

                match block_on(
                    connection::Builder::session()
                        .name(&name)
                        .replace_existing_names(false)
                        .allow_name_replacements(false)
                        .serve_at(&path, single_instance_dbus)
                        .build(),
                ) {
                    Ok(connection) => {
                        manage_instance_lock(app, InstanceLock { connection, name });
                    }
                    Err(zbus::Error::NameTaken) => {
                        block_on(async {
                            Connection::session()
                                .await?
                                .call_method(
                                    Some(&name),
                                    &path,
                                    Some("org.SingleInstance.DBus"),
                                    "ExecuteCallback",
                                    &(
                                        std::env::args_os()
                                            .map(|arg| arg.to_string_lossy().into_owned())
                                            .collect::<Vec<String>>(),
                                        std::env::current_dir()
                                            .unwrap_or_default()
                                            .to_string_lossy()
                                            .as_ref(),
                                    ),
                                )
                                .await
                        })
                        .map_err(|error| {
                            format!("failed to forward arguments to the running instance: {error}")
                        })?;
                        app.cleanup_before_exit();
                        std::process::exit(0);
                    }
                    Err(error) => {
                        tracing::warn!(
                            "single-instance: D-Bus session bus unavailable, launching normally: {error}"
                        );
                        return Ok(());
                    }
                }

                Ok(())
            })
            .build()
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use std::{
        io::{BufWriter, Error, ErrorKind, Write},
        os::unix::net::UnixStream,
        path::PathBuf,
    };

    use tauri::{
        plugin::{self, TauriPlugin},
        AppHandle, Config, Manager, Resource, Runtime,
    };
    use tokio::io::AsyncReadExt;

    #[cfg(feature = "semver")]
    use crate::semver_compat_string;
    use crate::{manage_instance_lock, SingleInstanceCallback};

    struct InstanceLock(PathBuf);

    impl Resource for InstanceLock {}

    impl Drop for InstanceLock {
        fn drop(&mut self) {
            socket_cleanup(&self.0);
        }
    }

    pub fn init<R: Runtime>(cb: Box<SingleInstanceCallback<R>>) -> TauriPlugin<R> {
        plugin::Builder::new("single-instance")
            .setup(|app, _api| {
                let socket = socket_path(app.config(), app.package_info());

                match notify_singleton(&socket) {
                    Ok(_) => {
                        std::process::exit(0);
                    }
                    Err(e) => match e.kind() {
                        ErrorKind::NotFound | ErrorKind::ConnectionRefused => {
                            socket_cleanup(&socket);
                            manage_instance_lock(app, InstanceLock(socket.clone()));
                            listen_for_other_instances(socket, app.clone(), cb);
                        }
                        _ => {
                            tracing::debug!(
                                "single_instance failed to notify - launching normally: {}",
                                e
                            );
                        }
                    },
                }
                Ok(())
            })
            .build()
    }

    fn socket_path(config: &Config, _package_info: &tauri::PackageInfo) -> PathBuf {
        let identifier = config.identifier.replace(['.', '-'].as_ref(), "_");

        #[cfg(feature = "semver")]
        let identifier = format!(
            "{identifier}_{}",
            semver_compat_string(&_package_info.version),
        );

        PathBuf::from(format!("/tmp/{}_si.sock", identifier))
    }

    fn socket_cleanup(socket: &PathBuf) {
        let _ = std::fs::remove_file(socket);
    }

    fn notify_singleton(socket: &PathBuf) -> Result<(), Error> {
        let stream = UnixStream::connect(socket)?;
        let mut bf = BufWriter::new(&stream);
        let cwd = std::env::current_dir()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        bf.write_all(cwd.as_bytes())?;
        bf.write_all(b"\0\0")?;
        let args_joined = std::env::args_os()
            .map(|arg| arg.to_string_lossy().into_owned())
            .collect::<Vec<String>>()
            .join("\0");
        bf.write_all(args_joined.as_bytes())?;
        bf.flush()?;
        drop(bf);
        Ok(())
    }

    fn listen_for_other_instances<A: Runtime>(
        socket: PathBuf,
        app: AppHandle<A>,
        mut cb: Box<SingleInstanceCallback<A>>,
    ) {
        tauri::async_runtime::spawn(async move {
            match tokio::net::UnixListener::bind(socket) {
                Ok(listener) => loop {
                    match listener.accept().await {
                        Ok((mut stream, _addr)) => {
                            let mut s = String::new();
                            match stream.read_to_string(&mut s).await {
                                Ok(_) => {
                                    let (cwd, args) = s.split_once("\0\0").unwrap_or_default();
                                    let args: Vec<String> =
                                        args.split('\0').map(String::from).collect();
                                    cb(app.app_handle(), args, cwd.to_string());
                                }
                                Err(e) => {
                                    tracing::debug!("single_instance failed to be notified: {e}")
                                }
                            }
                        }
                        Err(err) => {
                            tracing::debug!("single_instance failed to be notified: {}", err);
                            continue;
                        }
                    }
                },
                Err(err) => {
                    tracing::error!(
                        "single_instance failed to listen to other processes - launching normally: {}",
                        err
                    );
                }
            }
        });
    }
}

#[cfg(target_os = "windows")]
mod windows {
    use tauri::{
        plugin::{self, TauriPlugin},
        AppHandle, Resource, Runtime,
    };
    use windows_sys::Win32::{
        Foundation::{
            CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HWND, LPARAM, LRESULT, WPARAM,
        },
        System::{
            DataExchange::COPYDATASTRUCT,
            LibraryLoader::GetModuleHandleW,
            Threading::{CreateMutexW, ReleaseMutex},
        },
        UI::WindowsAndMessaging::{
            self as w32wm, AllowSetForegroundWindow, CreateWindowExW, DefWindowProcW,
            DestroyWindow, FindWindowW, GetWindowThreadProcessId, RegisterClassExW,
            SendMessageTimeoutW, CREATESTRUCTW, GWLP_USERDATA, GWL_STYLE, SMTO_NORMAL,
            WINDOW_LONG_PTR_INDEX, WM_COPYDATA, WM_CREATE, WM_DESTROY, WNDCLASSEXW, WS_EX_LAYERED,
            WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT, WS_OVERLAPPED, WS_POPUP,
            WS_VISIBLE,
        },
    };

    #[cfg(feature = "semver")]
    use crate::semver_compat_string;
    use crate::{manage_instance_lock, SingleInstanceCallback};

    const WMCOPYDATA_SINGLE_INSTANCE_DATA: usize = 1542;
    const WMCOPYDATA_SINGLE_INSTANCE_DATA_NUL: usize = 1543;
    const FORWARD_TIMEOUT_MS: u32 = 10_000;

    struct InstanceLock {
        mutex: isize,
        window: isize,
    }

    impl Resource for InstanceLock {}

    impl Drop for InstanceLock {
        fn drop(&mut self) {
            unsafe {
                ReleaseMutex(self.mutex as _);
                CloseHandle(self.mutex as _);
                DestroyWindow(self.window as _);
            }
        }
    }

    struct UserData<R: Runtime> {
        app: AppHandle<R>,
        callback: Box<SingleInstanceCallback<R>>,
    }

    impl<R: Runtime> UserData<R> {
        unsafe fn from_hwnd_raw(hwnd: HWND) -> *mut Self {
            unsafe { GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *mut Self }
        }

        unsafe fn from_hwnd<'a>(hwnd: HWND) -> &'a mut Self {
            unsafe { &mut *Self::from_hwnd_raw(hwnd) }
        }

        fn run_callback(&mut self, args: Vec<String>, cwd: String) {
            (self.callback)(&self.app, args, cwd)
        }
    }

    pub fn init<R: Runtime>(callback: Box<SingleInstanceCallback<R>>) -> TauriPlugin<R> {
        plugin::Builder::new("single-instance")
            .setup(|app, _api| {
                #[allow(unused_mut)]
                let mut id = app.config().identifier.clone();
                #[cfg(feature = "semver")]
                {
                    id.push('_');
                    id.push_str(semver_compat_string(&app.package_info().version).as_str());
                }

                let class_name = encode_wide(format!("{id}-sic"));
                let window_name = encode_wide(format!("{id}-siw"));
                let mutex_name = encode_wide(format!("{id}-sim"));

                let hmutex =
                    unsafe { CreateMutexW(std::ptr::null(), true.into(), mutex_name.as_ptr()) };

                if unsafe { GetLastError() } == ERROR_ALREADY_EXISTS {
                    unsafe {
                        let mut hwnd = std::ptr::null_mut();
                        for _ in 0..40 {
                            hwnd = FindWindowW(class_name.as_ptr(), window_name.as_ptr());
                            if !hwnd.is_null() {
                                break;
                            }
                            std::thread::sleep(std::time::Duration::from_millis(25));
                        }

                        if !hwnd.is_null() {
                            let mut pid = 0;
                            GetWindowThreadProcessId(hwnd, &mut pid);
                            if pid != 0 {
                                AllowSetForegroundWindow(pid);
                            }

                            let mut data = std::env::current_dir()
                                .unwrap_or_default()
                                .to_string_lossy()
                                .into_owned();
                            for arg in std::env::args_os() {
                                data.push('\0');
                                data.push_str(&arg.to_string_lossy());
                            }

                            let bytes = data.as_bytes();
                            let cds = COPYDATASTRUCT {
                                dwData: WMCOPYDATA_SINGLE_INSTANCE_DATA_NUL,
                                cbData: bytes.len() as _,
                                lpData: bytes.as_ptr() as _,
                            };

                            let sent = SendMessageTimeoutW(
                                hwnd,
                                WM_COPYDATA,
                                0,
                                &cds as *const _ as _,
                                SMTO_NORMAL,
                                FORWARD_TIMEOUT_MS,
                                std::ptr::null_mut(),
                            );
                            if sent == 0 {
                                tracing::warn!(
                                    "single_instance failed to forward arguments to the running instance within {FORWARD_TIMEOUT_MS}ms (error {})",
                                    GetLastError()
                                );
                            }
                        } else {
                            tracing::warn!(
                                "single_instance detected an existing instance mutex, but the target window was not found within 1000ms"
                            );
                        }

                        app.cleanup_before_exit();
                        std::process::exit(0);
                    }
                } else {
                    let userdata = UserData {
                        app: app.clone(),
                        callback,
                    };
                    let userdata = Box::into_raw(Box::new(userdata));
                    let hwnd = create_event_target_window::<R>(&class_name, &window_name, userdata);
                    manage_instance_lock(
                        app,
                        InstanceLock {
                            mutex: hmutex as _,
                            window: hwnd as _,
                        },
                    );
                }

                Ok(())
            })
            .build()
    }

    unsafe extern "system" fn single_instance_window_proc<R: Runtime>(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        match msg {
            WM_CREATE => {
                let create_struct = unsafe { &*(lparam as *const CREATESTRUCTW) };
                let userdata = create_struct.lpCreateParams as *const UserData<R>;
                unsafe { SetWindowLongPtrW(hwnd, GWLP_USERDATA, userdata as _) };
                0
            }
            WM_COPYDATA => {
                let cds = unsafe { &*(lparam as *const COPYDATASTRUCT) };
                let separator = match cds.dwData {
                    WMCOPYDATA_SINGLE_INSTANCE_DATA_NUL => '\0',
                    WMCOPYDATA_SINGLE_INSTANCE_DATA => '|',
                    _ => return 1,
                };

                let bytes = if cds.lpData.is_null() {
                    &[][..]
                } else {
                    unsafe { std::slice::from_raw_parts(cds.lpData as *const u8, cds.cbData as _) }
                };
                let bytes = if separator == '|' {
                    bytes.split(|b| *b == 0).next().unwrap_or_default()
                } else {
                    bytes
                };
                let data = String::from_utf8_lossy(bytes);

                let mut s = data.split(separator);
                let cwd = s.next().unwrap_or_default().to_string();
                let args = s.map(|s| s.to_string()).collect();

                let userdata = unsafe { UserData::<R>::from_hwnd(hwnd) };
                userdata.run_callback(args, cwd);
                1
            }
            WM_DESTROY => {
                let userdata = unsafe { UserData::<R>::from_hwnd_raw(hwnd) };
                drop(unsafe { Box::from_raw(userdata) });
                0
            }
            _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
        }
    }

    fn create_event_target_window<R: Runtime>(
        class_name: &[u16],
        window_name: &[u16],
        userdata: *const UserData<R>,
    ) -> HWND {
        unsafe {
            let class = WNDCLASSEXW {
                cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
                style: 0,
                lpfnWndProc: Some(single_instance_window_proc::<R>),
                cbClsExtra: 0,
                cbWndExtra: 0,
                hInstance: GetModuleHandleW(std::ptr::null()),
                hIcon: std::ptr::null_mut(),
                hCursor: std::ptr::null_mut(),
                hbrBackground: std::ptr::null_mut(),
                lpszMenuName: std::ptr::null(),
                lpszClassName: class_name.as_ptr(),
                hIconSm: std::ptr::null_mut(),
            };

            RegisterClassExW(&class);

            let hwnd = CreateWindowExW(
                WS_EX_NOACTIVATE | WS_EX_TRANSPARENT | WS_EX_LAYERED | WS_EX_TOOLWINDOW,
                class_name.as_ptr(),
                window_name.as_ptr(),
                WS_OVERLAPPED,
                0,
                0,
                0,
                0,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                GetModuleHandleW(std::ptr::null()),
                userdata as _,
            );
            SetWindowLongPtrW(hwnd, GWL_STYLE, (WS_VISIBLE | WS_POPUP) as isize);
            hwnd
        }
    }

    fn encode_wide(string: impl AsRef<std::ffi::OsStr>) -> Vec<u16> {
        std::os::windows::prelude::OsStrExt::encode_wide(string.as_ref())
            .chain(std::iter::once(0))
            .collect()
    }

    #[cfg(target_pointer_width = "32")]
    #[allow(non_snake_case)]
    unsafe fn SetWindowLongPtrW(hwnd: HWND, index: WINDOW_LONG_PTR_INDEX, value: isize) -> isize {
        unsafe { w32wm::SetWindowLongW(hwnd, index, value as _) as _ }
    }

    #[cfg(target_pointer_width = "64")]
    #[allow(non_snake_case)]
    unsafe fn SetWindowLongPtrW(hwnd: HWND, index: WINDOW_LONG_PTR_INDEX, value: isize) -> isize {
        unsafe { w32wm::SetWindowLongPtrW(hwnd, index, value) }
    }

    #[cfg(target_pointer_width = "32")]
    #[allow(non_snake_case)]
    unsafe fn GetWindowLongPtrW(hwnd: HWND, index: WINDOW_LONG_PTR_INDEX) -> isize {
        unsafe { w32wm::GetWindowLongW(hwnd, index) as _ }
    }

    #[cfg(target_pointer_width = "64")]
    #[allow(non_snake_case)]
    unsafe fn GetWindowLongPtrW(hwnd: HWND, index: WINDOW_LONG_PTR_INDEX) -> isize {
        unsafe { w32wm::GetWindowLongPtrW(hwnd, index) }
    }
}

#[cfg(any(
    target_os = "linux",
    target_os = "dragonfly",
    target_os = "freebsd",
    target_os = "netbsd",
    target_os = "openbsd"
))]
pub use linux::init;
#[cfg(target_os = "macos")]
pub use macos::init;
#[cfg(target_os = "windows")]
pub use windows::init;
