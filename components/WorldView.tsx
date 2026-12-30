import type { FC } from 'react';
import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { ICONS } from '../constants';
import { useWorldViewContext, WorldViewContext } from '../contexts/WorldViewContext';
import {
  captureActiveProjectIdentity,
  getProjectTargetIdentity,
  getProjectTargetStorageId,
  identityUnchanged,
} from '../features/project/projectIdentity';
import {
  buildLocationOccurrenceKey,
  type LocationSceneMatches,
  type SceneAtLocation,
  selectLocationScenesIndex,
} from '../features/project/sceneLocationResolver';
import { uploadWorldImageThunk } from '../features/project/thunks/worldThunks';
import { useWorldView } from '../hooks/useWorldView';
import { logger } from '../services/logger';
import {
  filterByQuery,
  type RosterSort,
  sortByMode,
  worldCompleteness,
} from '../services/rosterMetrics';
import { storageService } from '../services/storageService';
import type { View, World } from '../types';
import { CompletenessRing } from './roster/CompletenessRing';
import { RosterToolbar } from './roster/RosterToolbar';
import { AddNewCard } from './ui/AddNewCard';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { DebouncedInput } from './ui/DebouncedInput';
import { DebouncedTextarea } from './ui/DebouncedTextarea';
import { EmptyState } from './ui/EmptyState';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { Input } from './ui/Input';
import { Modal } from './ui/Modal';
import { PageContainer } from './ui/PageContainer';
import { SectionIcon } from './ui/SectionIcon';
import { Spinner } from './ui/Spinner';
import { Textarea } from './ui/Textarea';
import { LocationCoordinatesReadout } from './world/LocationCoordinatesReadout';

// QNBS-v3 (#1562): lazy-load the Fictional Atlas & Scene Routes modal on explicit click so writing and world cards pay zero bytes.
const LazyWorldAtlasExplorerModal = lazy(() =>
  import('./world/WorldAtlasExplorerModal').then((m) => ({ default: m.WorldAtlasExplorerModal })),
);

const RouteAtlasAction: FC<{ hasWorlds: boolean }> = ({ hasWorlds }) => {
  const { t } = useWorldViewContext();
  const [isOpen, setIsOpen] = useState(false);
  if (!hasWorlds) return null;
  return (
    <>
      <Button variant="secondary" size="sm" className="min-h-touch" onClick={() => setIsOpen(true)}>
        {t('worlds.explorer.openButton')}
      </Button>
      {isOpen && (
        <ErrorBoundary onReset={() => setIsOpen(false)}>
          <Suspense fallback={null}>
            <LazyWorldAtlasExplorerModal isOpen={isOpen} onClose={() => setIsOpen(false)} />
          </Suspense>
        </ErrorBoundary>
      )}
    </>
  );
};

// QNBS-v3: reads through the selected backend so Tauri uploads and views use the same storage location.
const loadStoredWorldImage = async (id: string, projectId: string): Promise<string | null> => {
  const image = await storageService.getImage(id, projectId);
  return image
    ? image.startsWith('data:image/')
      ? image
      : `data:image/png;base64,${image}`
    : null;
};

const startWorldImageLoad = ({
  id,
  hasImage,
  projectId,
  projectIdentity,
  setImageUrl,
}: {
  id: string | undefined;
  hasImage: boolean | undefined;
  projectId: string;
  projectIdentity: string | null;
  setImageUrl: (imageUrl: string | null) => void;
}): (() => void) => {
  setImageUrl(null);
  if (!id || !hasImage) return () => {};

  let isMounted = true;
  void loadStoredWorldImage(id, projectId)
    .then((image) => {
      const isCurrentProject = identityUnchanged(projectIdentity, captureActiveProjectIdentity());
      if (isMounted && isCurrentProject) setImageUrl(image);
    })
    .catch((error) => {
      // QNBS-v3: an unavailable image must retain the placeholder instead of causing an unhandled async rejection.
      logger.warn('Failed to load world image', { error: String(error) });
    });
  return () => {
    isMounted = false;
  };
};

const useStoredImage = (id: string | undefined, hasImage: boolean | undefined) => {
  const projectId = useAppSelector(
    (state) => getProjectTargetStorageId(state.project?.present) ?? 'default',
  );
  const projectIdentity = useAppSelector((state) =>
    getProjectTargetIdentity(state.project?.present),
  );
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  useEffect(
    () => startWorldImageLoad({ id, hasImage, projectId, projectIdentity, setImageUrl }),
    [id, hasImage, projectId, projectIdentity],
  );
  return imageUrl;
};

// --- SUB-COMPONENTS ---

const TabButton: FC<{
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  controls: string;
}> = React.memo(({ active, onClick, children, controls }) => (
  <button
    type="button"
    role="tab"
    aria-selected={active}
    aria-controls={controls}
    onClick={onClick}
    className={`px-4 py-2 text-sm font-medium rounded-t-lg border-b-2 transition-colors ${active ? 'border-[var(--sc-accent)] text-[var(--sc-text-primary)]' : 'border-transparent text-[var(--sc-text-muted)] hover:border-[var(--sc-border-subtle)] hover:text-[var(--sc-text-secondary)]'}`}
  >
    {children}
  </button>
));
TabButton.displayName = 'TabButton';

function flushOnBlur(
  currentValue: string,
  commit: (value: string) => void,
): React.FocusEventHandler<HTMLInputElement | HTMLTextAreaElement> {
  return (event) => {
    if (event.currentTarget.value !== currentValue) {
      commit(event.currentTarget.value);
    }
  };
}

interface DetailFieldProps {
  label: string;
  field: 'geography' | 'culture' | 'magicSystem';
  value: string;
}

const DetailField: FC<DetailFieldProps> = React.memo(({ label, field, value }) => {
  const { t, handleFieldChange, handleRegenerateField, isRegeneratingField, openingSceneId } =
    useWorldViewContext();
  const fullLabel = `${t('characters.edit.regenerate')} ${label}`;
  return (
    <div className="space-y-2">
      <div className="flex justify-between items-center">
        <label
          htmlFor={`world-${field}`}
          className="text-sm font-medium text-[var(--sc-text-secondary)]"
        >
          {label}
        </label>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => handleRegenerateField(field)}
          disabled={isRegeneratingField === field}
          title={fullLabel}
          aria-label={fullLabel}
        >
          {isRegeneratingField === field ? (
            <Spinner />
          ) : (
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
              className="w-4 h-4 text-[var(--sc-accent)]"
              aria-hidden="true"
            >
              {ICONS.RECYCLE}
            </svg>
          )}
        </Button>
      </div>
      <DebouncedTextarea
        id={`world-${field}`}
        value={value}
        readOnly={Boolean(openingSceneId)}
        onDebouncedChange={(newValue) => handleFieldChange(field, newValue)}
        onBlur={flushOnBlur(value, (nextValue) => handleFieldChange(field, nextValue))}
        className="min-h-[120px]"
        aria-label={label}
      />
    </div>
  );
});
DetailField.displayName = 'DetailField';

const EMPTY_LOCATION_SCENES: LocationSceneMatches = { definite: [], ambiguous: [] };

const SceneLinkItems: FC<{
  scenes: readonly SceneAtLocation[];
  worldId: string;
  locationId: string;
}> = React.memo(({ scenes, worldId, locationId }) => {
  const { t, canOpenScene, openingSceneId, handleOpenScene } = useWorldViewContext();

  const onSceneClick = async (
    event: React.MouseEvent<HTMLButtonElement>,
    sectionId: string,
  ): Promise<void> => {
    if (!canOpenScene || openingSceneId) return;
    const trigger = event.currentTarget;
    const opened = await handleOpenScene({ sectionId, worldId, locationId });
    if (!opened && trigger.isConnected) {
      trigger.focus();
    }
  };

  const isBusy = Boolean(openingSceneId);
  return (
    <ul className="space-y-1.5">
      {scenes.map((scene) => {
        const label = scene.title.trim() || t('manuscript.location.untitled');
        return (
          <li key={scene.id}>
            {canOpenScene ? (
              <button
                type="button"
                aria-disabled={isBusy}
                aria-busy={openingSceneId === scene.id}
                onClick={(event) => {
                  void onSceneClick(event, scene.id);
                }}
                className={`min-h-touch w-full flex items-center justify-between gap-2 rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] px-3 py-2 text-start text-sm text-[var(--sc-text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)] ${
                  isBusy
                    ? 'opacity-60 cursor-wait'
                    : 'hover:bg-[var(--sc-surface-overlay)] cursor-pointer'
                }`}
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="text-[var(--sc-text-muted)] me-1.5 tabular-nums">
                    {scene.order}.
                  </span>
                  {label}
                </span>
                <span className="shrink-0 text-xs font-medium text-[var(--sc-accent)]">
                  {t('worlds.locations.openScene')}
                </span>
              </button>
            ) : (
              <div className="rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] px-3 py-2 text-sm text-[var(--sc-text-primary)] [overflow-wrap:anywhere]">
                <span className="text-[var(--sc-text-muted)] me-1.5 tabular-nums">
                  {scene.order}.
                </span>
                {label}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
});
SceneLinkItems.displayName = 'SceneLinkItems';

const LocationScenesList: FC<{
  matches: LocationSceneMatches;
  worldId: string;
  locationId: string;
}> = React.memo(({ matches, worldId, locationId }) => {
  const { t } = useWorldViewContext();
  const hasDefinite = matches.definite.length > 0;
  const hasAmbiguous = matches.ambiguous.length > 0;
  return (
    <div className="border-t border-[var(--sc-border-subtle)] pt-2 space-y-1.5">
      <p className="text-xs font-medium text-[var(--sc-text-secondary)]">
        {t('worlds.locations.scenesHeading')}
      </p>
      {!hasDefinite && !hasAmbiguous && (
        <p className="text-xs text-[var(--sc-text-muted)]">{t('worlds.locations.scenesEmpty')}</p>
      )}
      {hasDefinite && (
        <SceneLinkItems scenes={matches.definite} worldId={worldId} locationId={locationId} />
      )}
      {hasAmbiguous && (
        <div className="space-y-1.5">
          <p role="note" className="text-xs text-[var(--sc-warning-fg)]">
            {t('manuscript.location.ambiguous')}
          </p>
          <SceneLinkItems scenes={matches.ambiguous} worldId={worldId} locationId={locationId} />
        </div>
      )}
    </div>
  );
});
LocationScenesList.displayName = 'LocationScenesList';

const buildLocationRowKey = (
  worldId: string,
  locationId: string,
  duplicateOrdinal: number,
): string =>
  duplicateOrdinal === 0
    ? JSON.stringify([worldId, locationId])
    : JSON.stringify([worldId, locationId, duplicateOrdinal]);

const WorldLocationsTab: FC<{ world: World; hidden: boolean }> = React.memo(({ world, hidden }) => {
  const { t, handleLocationChange, addLocation, deleteLocation, openingSceneId } =
    useWorldViewContext();
  const locationScenesIndex = useAppSelector(selectLocationScenesIndex);
  const isBusy = Boolean(openingSceneId);
  const seenLocationIds = new Map<string, number>();
  return (
    <div id="tabpanel-locations-w" role="tabpanel" hidden={hidden} className="space-y-4">
      {(world.locations || []).map((loc, idx) => {
        const duplicateOrdinal = seenLocationIds.get(loc.id) ?? 0;
        seenLocationIds.set(loc.id, duplicateOrdinal + 1);
        const rowKey = buildLocationRowKey(world.id, loc.id, duplicateOrdinal);
        const occurrenceKey = buildLocationOccurrenceKey(world.id, loc.id, idx);
        const matches =
          locationScenesIndex.byOccurrenceKey.get(occurrenceKey) ?? EMPTY_LOCATION_SCENES;
        return (
          <div
            key={rowKey}
            className="border border-[var(--sc-border-subtle)] bg-[var(--glass-bg)] p-3 rounded-md space-y-2"
          >
            <div className="flex justify-between items-center">
              <Input
                placeholder={t('worlds.edit.locationNamePlaceholder')}
                value={loc.name}
                readOnly={isBusy}
                onChange={(e) => handleLocationChange(loc.id, 'name', e.target.value)}
                className="font-semibold text-[var(--sc-text-primary)] bg-transparent border-0 focus:ring-1 focus:bg-[var(--sc-surface-overlay)] h-auto"
              />
              <Button
                variant="ghost"
                size="sm"
                disabled={isBusy}
                onClick={() => deleteLocation(loc.id)}
                className="text-[var(--sc-danger-fg)] hover:bg-[var(--sc-danger-bg)]"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.5}
                  stroke="currentColor"
                  className="w-5 h-5"
                >
                  {ICONS.TRASH}
                </svg>
              </Button>
            </div>
            <Textarea
              placeholder={t('worlds.edit.locationDescPlaceholder')}
              value={loc.description}
              readOnly={isBusy}
              onChange={(e) => handleLocationChange(loc.id, 'description', e.target.value)}
              className="min-h-[80px]"
              rows={3}
            />
            <div className="border-t border-[var(--sc-border-subtle)] pt-2 space-y-1.5">
              <p className="text-xs font-medium text-[var(--sc-text-secondary)]">
                {t('worlds.locations.coordinatesHeading')}
              </p>
              <LocationCoordinatesReadout coordinates={loc.coordinates} />
            </div>
            <LocationScenesList matches={matches} worldId={world.id} locationId={loc.id} />
          </div>
        );
      })}
      <Button
        variant="secondary"
        size="sm"
        disabled={isBusy}
        onClick={addLocation}
        className="w-full"
      >
        {t('worlds.edit.addLocation')}
      </Button>
    </div>
  );
});
WorldLocationsTab.displayName = 'WorldLocationsTab';

const WorldAtlas: FC = () => {
  const {
    t,
    selectedWorld,
    handleFieldChange,
    isGeneratingProfile,
    handleGenerateImage,
    isGeneratingImage,
    setIsAtlasOpen,
    handleDelete,
    refinementPrompt,
    setRefinementPrompt,
    handleRefineImage,
    isRefiningImage,
    handleTimelineChange,
    addTimelineEvent,
    deleteTimelineEvent,
    openingSceneId,
  } = useWorldViewContext();
  const [activeTab, setActiveTab] = useState('overview');
  const imageUrl = useStoredImage(selectedWorld?.id, selectedWorld?.hasAmbianceImage);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dispatch = useAppDispatch();
  const isBusy = Boolean(openingSceneId);

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files?.[0] && selectedWorld) {
      const file = event.target.files[0];
      await dispatch(uploadWorldImageThunk({ worldId: selectedWorld.id, file }));
    }
  };

  if (!selectedWorld) return null;

  return (
    <Modal
      isOpen={true}
      onClose={() => setIsAtlasOpen(false)}
      title={t('worlds.atlas.title', { name: selectedWorld.name })}
      size="xl"
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-1 space-y-4">
          <div className="relative aspect-video w-full rounded-lg bg-[var(--sc-surface-overlay)]/50 flex items-center justify-center overflow-hidden border border-[var(--sc-border-subtle)]">
            {selectedWorld.hasAmbianceImage && imageUrl ? (
              <img src={imageUrl} alt={selectedWorld.name} className="w-full h-full object-cover" />
            ) : (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1.5}
                stroke="currentColor"
                className="w-24 h-24 text-[var(--sc-text-muted)]"
              >
                {ICONS.PHOTO}
              </svg>
            )}
            {(isGeneratingImage || isRefiningImage) && (
              <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center text-[var(--sc-text-primary)]">
                <Spinner className="w-8 h-8" />{' '}
                <p className="mt-2 text-sm">{t('worlds.edit.generatingImage')}</p>
              </div>
            )}

            {/* Hidden File Input */}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept="image/*"
              className="hidden"
            />
          </div>
          <div className="flex gap-2">
            <Button
              onClick={handleGenerateImage}
              disabled={isGeneratingImage || !selectedWorld.description}
              className="flex-1"
              title={t('worlds.edit.generateImageButton')}
            >
              {isGeneratingImage ? (
                <Spinner />
              ) : (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.5}
                  stroke="currentColor"
                  className="w-5 h-5 mr-2"
                >
                  {ICONS.PHOTO}
                </svg>
              )}
              {t('common.generate')}
            </Button>
            <Button
              onClick={handleUploadClick}
              variant="secondary"
              className="px-3 shrink-0 flex items-center justify-center"
              title={t('worlds.uploadImage')}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1.5}
                stroke="currentColor"
                className="w-5 h-5"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
                />
              </svg>
            </Button>
          </div>
          {selectedWorld.hasAmbianceImage && (
            <div className="space-y-2">
              <label
                htmlFor="refine-prompt-world"
                className="text-sm font-medium text-[var(--sc-text-secondary)]"
              >
                {t('worlds.atlas.refineLabel')}
              </label>
              <Input
                id="refine-prompt-world"
                placeholder={t('worlds.atlas.refinePlaceholder')}
                value={refinementPrompt}
                onChange={(e) => setRefinementPrompt(e.target.value)}
                disabled={isRefiningImage}
              />
              <Button
                onClick={handleRefineImage}
                disabled={isRefiningImage || !refinementPrompt}
                className="w-full"
              >
                {isRefiningImage ? (
                  <Spinner />
                ) : (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={1.5}
                    stroke="currentColor"
                    className="w-5 h-5 mr-2"
                  >
                    {ICONS.SPARKLES}
                  </svg>
                )}
                {t('worlds.atlas.refineButton')}
              </Button>
            </div>
          )}
        </div>
        <div className="md:col-span-2">
          <div className="flex justify-between items-center p-0 mb-2">
            <DebouncedInput
              aria-label={t('worlds.edit.name')}
              value={selectedWorld.name}
              readOnly={isBusy}
              onDebouncedChange={(value) => handleFieldChange('name', value)}
              onBlur={flushOnBlur(selectedWorld.name, (value) => handleFieldChange('name', value))}
              className="bg-transparent border-0 p-0 text-2xl font-semibold text-[var(--sc-text-primary)] h-auto focus:ring-0 focus:bg-[var(--sc-text-primary)]/10 rounded-md px-2 w-full mr-2"
            />
            <Button
              variant="danger"
              size="sm"
              onClick={() => handleDelete(selectedWorld.id)}
              title={t('worlds.deleteLabel', { name: selectedWorld.name })}
              aria-label={t('worlds.deleteLabel', { name: selectedWorld.name })}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1.5}
                stroke="currentColor"
                className="w-5 h-5"
              >
                {ICONS.TRASH}
              </svg>
            </Button>
          </div>
          <div className="border-b border-[var(--sc-border-subtle)] overflow-x-auto">
            <div
              role="tablist"
              aria-label={t('worlds.editorTabsAriaLabel')}
              className="flex items-center space-x-1 min-w-max"
            >
              <TabButton
                active={activeTab === 'overview'}
                onClick={() => setActiveTab('overview')}
                controls="tabpanel-overview-w"
              >
                {t('worlds.tabs.overview')}
              </TabButton>
              <TabButton
                active={activeTab === 'details'}
                onClick={() => setActiveTab('details')}
                controls="tabpanel-details-w"
              >
                {t('worlds.tabs.details')}
              </TabButton>
              <TabButton
                active={activeTab === 'timeline'}
                onClick={() => setActiveTab('timeline')}
                controls="tabpanel-timeline-w"
              >
                {t('worlds.tabs.timeline')}
              </TabButton>
              <TabButton
                active={activeTab === 'locations'}
                onClick={() => setActiveTab('locations')}
                controls="tabpanel-locations-w"
              >
                {t('worlds.tabs.locations')}
              </TabButton>
              <TabButton
                active={activeTab === 'notes'}
                onClick={() => setActiveTab('notes')}
                controls="tabpanel-notes-w"
              >
                {t('worlds.tabs.notes')}
              </TabButton>
            </div>
          </div>
          <div className="p-0 pt-4 max-h-[55vh] overflow-y-auto">
            {isGeneratingProfile && (
              <div className="flex items-center justify-center space-x-2 text-[var(--sc-text-secondary)] p-8">
                <Spinner />
                <p>{t('worlds.loading.profile')}</p>
              </div>
            )}
            <div
              id="tabpanel-overview-w"
              role="tabpanel"
              hidden={isGeneratingProfile || activeTab !== 'overview'}
              className="space-y-2"
            >
              <label
                htmlFor="world-description"
                className="text-sm font-medium text-[var(--sc-text-secondary)]"
              >
                {t('worlds.edit.description')}
              </label>
              <DebouncedTextarea
                id="world-description"
                value={selectedWorld.description}
                readOnly={isBusy}
                onDebouncedChange={(value) => handleFieldChange('description', value)}
                onBlur={flushOnBlur(selectedWorld.description, (value) =>
                  handleFieldChange('description', value),
                )}
                className="min-h-[150px]"
                aria-label={t('worlds.edit.description')}
              />
            </div>
            <div
              id="tabpanel-details-w"
              role="tabpanel"
              hidden={isGeneratingProfile || activeTab !== 'details'}
              className="space-y-4"
            >
              <DetailField
                label={t('worlds.edit.geography')}
                field="geography"
                value={selectedWorld.geography}
              />
              <DetailField
                label={t('worlds.edit.culture')}
                field="culture"
                value={selectedWorld.culture}
              />
              <DetailField
                label={t('worlds.edit.magicSystem')}
                field="magicSystem"
                value={selectedWorld.magicSystem}
              />
            </div>
            <div
              id="tabpanel-timeline-w"
              role="tabpanel"
              hidden={isGeneratingProfile || activeTab !== 'timeline'}
              className="space-y-4"
            >
              {(selectedWorld.timeline || []).map((event, _index) => (
                <div
                  key={event.id}
                  className="grid grid-cols-1 md:grid-cols-3 gap-2 items-start border border-[var(--sc-border-subtle)] bg-[var(--glass-bg)] p-2 rounded-md"
                >
                  <Input
                    placeholder={t('worlds.edit.eraPlaceholder')}
                    value={event.era}
                    readOnly={isBusy}
                    onChange={(e) => handleTimelineChange(event.id, 'era', e.target.value)}
                  />
                  <Textarea
                    placeholder={t('worlds.edit.eventPlaceholder')}
                    value={event.description}
                    readOnly={isBusy}
                    onChange={(e) => handleTimelineChange(event.id, 'description', e.target.value)}
                    className="md:col-span-2 min-h-[60px]"
                    rows={2}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={isBusy}
                    onClick={() => deleteTimelineEvent(event.id)}
                    className="text-[var(--sc-danger-fg)] hover:bg-[var(--sc-danger-bg)] md:col-start-3 justify-self-end"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth={1.5}
                      stroke="currentColor"
                      className="w-5 h-5"
                    >
                      {ICONS.TRASH}
                    </svg>
                  </Button>
                </div>
              ))}
              <Button
                variant="secondary"
                size="sm"
                disabled={isBusy}
                onClick={addTimelineEvent}
                className="w-full"
              >
                {t('worlds.edit.addEvent')}
              </Button>
            </div>
            <WorldLocationsTab
              world={selectedWorld}
              hidden={isGeneratingProfile || activeTab !== 'locations'}
            />
            <div
              id="tabpanel-notes-w"
              role="tabpanel"
              hidden={isGeneratingProfile || activeTab !== 'notes'}
              className="space-y-2"
            >
              <label
                htmlFor="world-notes"
                className="text-sm font-medium text-[var(--sc-text-secondary)]"
              >
                {t('worlds.edit.notes')}
              </label>
              <DebouncedTextarea
                id="world-notes"
                value={selectedWorld.notes}
                readOnly={isBusy}
                onDebouncedChange={(value) => handleFieldChange('notes', value)}
                onBlur={flushOnBlur(selectedWorld.notes, (value) =>
                  handleFieldChange('notes', value),
                )}
                className="min-h-[300px]"
                aria-label={t('worlds.edit.notes')}
              />
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};

const AIProfileModal: FC = () => {
  const { t, isAiModalOpen, setIsAiModalOpen, aiConcept, setAiConcept, handleGenerateProfile } =
    useWorldViewContext();
  return (
    <Modal
      isOpen={isAiModalOpen}
      onClose={() => setIsAiModalOpen(false)}
      title={t('worlds.aiModal.title')}
    >
      <div className="space-y-4">
        <p className="text-[var(--sc-text-secondary)]">{t('worlds.aiModal.description')}</p>
        <DebouncedTextarea
          placeholder={t('worlds.aiModal.placeholder')}
          value={aiConcept}
          onDebouncedChange={setAiConcept}
          rows={4}
        />
        <div className="flex justify-end">
          <Button onClick={handleGenerateProfile} disabled={!aiConcept}>
            {t('worlds.aiModal.button')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

const DeleteConfirmationModal: FC = () => {
  const { t, worldToDelete, setWorldToDelete, confirmDelete } = useWorldViewContext();
  if (!worldToDelete) return null;

  return (
    <Modal
      isOpen={true}
      onClose={() => setWorldToDelete(null)}
      title={t('worlds.deleteLabel', { name: worldToDelete.name })}
    >
      <div className="space-y-4">
        <p className="text-[var(--sc-text-secondary)]">{t('worlds.deleteConfirm')}</p>
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={() => setWorldToDelete(null)}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" onClick={confirmDelete}>
            {t('outline.confirm.deleteAction')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

const WorldCard: FC<{ world: World; animationIndex: number }> = React.memo(
  ({ world, animationIndex }) => {
    const { t, handleSelect } = useWorldViewContext();
    const imageUrl = useStoredImage(world.id, world.hasAmbianceImage);
    const completeness = worldCompleteness(world);

    return (
      <Card
        as="button"
        onClick={() => handleSelect(world)}
        className="group block w-full text-left relative overflow-hidden transition-all duration-300 hover:-translate-y-1 animate-in"
        style={{ '--index': animationIndex } as React.CSSProperties}
      >
        {/* QNBS-v3: atlas-completeness ring — at-a-glance signal of how developed a world is */}
        <div className="absolute right-2 top-2 z-10 rounded-full bg-[var(--sc-surface-base)]/70 p-0.5 backdrop-blur-sm">
          <CompletenessRing
            value={completeness}
            label={t('roster.completeness', { percent: String(completeness) })}
          />
        </div>
        <div className="aspect-video w-full bg-[var(--sc-surface-overlay)]/50 flex items-center justify-center overflow-hidden">
          {world.hasAmbianceImage && imageUrl ? (
            <img
              src={imageUrl}
              alt={world.name}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          ) : (
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
              className="w-16 h-16 text-[var(--sc-text-muted)]"
            >
              {ICONS.WORLD}
            </svg>
          )}
        </div>
        <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-[var(--background-gradient-overlay-start)] via-[var(--card-gradient-overlay)] to-transparent">
          <h3 className="font-bold text-lg text-[var(--sc-text-on-accent)] truncate">
            {world.name}
          </h3>
          <p className="text-sm text-[var(--sc-text-secondary)] truncate">{world.description}</p>
        </div>
      </Card>
    );
  },
);
WorldCard.displayName = 'WorldCard';

const WorldViewUI: FC = () => {
  const { t, handleAddNewManually, handleAddNewWithAI, worlds, isAtlasOpen } =
    useWorldViewContext();

  // QNBS-v3: ephemeral roster UI state (search/sort) — kept local, not in Redux/the view hook.
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<RosterSort>('name-asc');

  const displayed = useMemo(() => {
    const filtered = filterByQuery(worlds, searchQuery, (w) => w.name);
    return sortByMode(filtered, sortBy, (w) => w.name, worldCompleteness);
  }, [worlds, searchQuery, sortBy]);

  const stats = useMemo(() => {
    const developed = worlds.filter((w) => worldCompleteness(w) >= 75).length;
    const locations = worlds.reduce((sum, w) => sum + (w.locations?.length ?? 0), 0);
    const avg =
      worlds.length === 0
        ? 0
        : Math.round(worlds.reduce((sum, w) => sum + worldCompleteness(w), 0) / worlds.length);
    return [
      { label: t('worlds.stats.total'), value: worlds.length },
      { label: t('worlds.stats.developed'), value: developed },
      { label: t('worlds.stats.locations'), value: locations },
      { label: t('worlds.stats.avgCompleteness'), value: `${avg}%` },
    ];
  }, [worlds, t]);

  return (
    <div>
      {/* QNBS-v3: view-level section header with colored SSOT icon */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <SectionIcon section="world" size="lg" />
          <h1 className="text-2xl font-bold text-[var(--sc-text-primary)]">{t('sidebar.world')}</h1>
        </div>
        <RouteAtlasAction hasWorlds={worlds.length > 0} />
      </div>
      {worlds.length > 0 && (
        <RosterToolbar
          t={t}
          stats={stats}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          sort={sortBy}
          onSortChange={setSortBy}
          resultCount={displayed.length}
          totalCount={worlds.length}
          searchPlaceholder={t('worlds.searchPlaceholder')}
          searchAriaLabel={t('worlds.searchAriaLabel')}
          sortAriaLabel={t('roster.sortAriaLabel')}
        />
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6">
        <div className="animate-in" style={{ '--index': 0 } as React.CSSProperties}>
          <AddNewCard
            title={t('worlds.addNewManually')}
            description={t('worlds.addNewManuallyHint')}
            onClick={handleAddNewManually}
            icon={ICONS.ADD}
            variant="default"
          />
        </div>
        <div className="animate-in" style={{ '--index': 1 } as React.CSSProperties}>
          <AddNewCard
            title={t('worlds.addNewWithAI')}
            description={t('worlds.addNewWithAIHint')}
            onClick={handleAddNewWithAI}
            icon={ICONS.SPARKLES}
            variant="primary"
          />
        </div>
        {worlds.length === 0 && (
          // X-3: authored empty state — appears below add buttons when world is empty
          <div className="col-span-full mt-4">
            <EmptyState
              title={t('worlds.emptyState.title')}
              description={t('worlds.emptyState.description')}
              compact
            />
          </div>
        )}
        {worlds.length > 0 && displayed.length === 0 && (
          // QNBS-v3: search yielded nothing — distinct from the worlds-empty state above
          <div className="col-span-full mt-4">
            <EmptyState
              title={t('roster.noResults.title')}
              description={t('roster.noResults.description', { query: searchQuery })}
              compact
            />
          </div>
        )}
        {displayed.map((world, index) => (
          // QNBS-v3: content-visibility skips rendering off-screen world cards — measurable win for large world collections.
          <div
            key={world.id}
            style={{ contentVisibility: 'auto', containIntrinsicSize: '0 160px' }}
          >
            <WorldCard world={world} animationIndex={index + 2} />
          </div>
        ))}
      </div>
      {isAtlasOpen && <WorldAtlas />}
      <AIProfileModal />
      <DeleteConfirmationModal />
    </div>
  );
};

export const WorldView: FC<{ onNavigate?: (view: View) => void }> = ({ onNavigate }) => {
  const contextValue = useWorldView({ onNavigate });
  return (
    <WorldViewContext.Provider value={contextValue}>
      <PageContainer>
        <WorldViewUI />
      </PageContainer>
    </WorldViewContext.Provider>
  );
};
