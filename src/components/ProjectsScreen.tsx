import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crown,
  FolderKanban,
  Layers,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';
import { PresetProgram, SavedProjectRecord, VipAccessStatus } from '../types/plc';
import { FREE_PROJECT_LIMIT } from '../engine/projectStorage';
import { INDUSTRIAL_TEMPLATES } from '../data/templates';
import { useI18n } from '../i18n/LanguageContext';
import { BACK_PRIORITY, useBackLayer } from '../utils/backStack';
import { getTemplateCopy, localizeNetworkTitle } from '../i18n/translations';

interface ProjectsScreenProps {
  username: string;
  fullName?: string;
  isAdmin?: boolean;
  projects: SavedProjectRecord[];
  vipStatus: VipAccessStatus;
  onCreateProject: (name: string) => void;
  onCreateFromTemplate: (template: PresetProgram) => void;
  onOpenProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onOpenUpgrade: (reason?: string) => void;
  onOpenProfile: () => void;
}

export const ProjectsScreen: React.FC<ProjectsScreenProps> = ({
  username,
  fullName,
  isAdmin,
  projects,
  vipStatus,
  onCreateProject,
  onCreateFromTemplate,
  onOpenProject,
  onDeleteProject,
  onOpenUpgrade,
  onOpenProfile,
}) => {
  const { t, lang, isRtl, formatDateTime } = useI18n();
  const [showNewDialog, setShowNewDialog] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectError, setNewProjectError] = useState<string | null>(null);
  const [pendingDeleteProject, setPendingDeleteProject] =
    useState<SavedProjectRecord | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  useBackLayer(showNewDialog, () => setShowNewDialog(false), BACK_PRIORITY.dialog);
  useBackLayer(Boolean(pendingDeleteProject), () => setPendingDeleteProject(null), BACK_PRIORITY.dialog);
  useBackLayer(templatesOpen, () => setTemplatesOpen(false), BACK_PRIORITY.collapsible);

  const hasVipAccess = vipStatus.effectiveVip;
  const atFreeLimit = !hasVipAccess && projects.length >= FREE_PROJECT_LIMIT;
  const displayName = fullName?.trim() ? fullName.trim() : username;
  const avatarInitial = (displayName.trim()[0] || 'U').toUpperCase();

  const openCreateDialog = () => {
    if (atFreeLimit) {
      onOpenUpgrade(
        t('projects.limitReasonCount', {
          limit: FREE_PROJECT_LIMIT,
          count: projects.length,
        })
      );
      return;
    }
    setNewProjectName('');
    setNewProjectError(null);
    setShowNewDialog(true);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasVipAccess && projects.length >= FREE_PROJECT_LIMIT) {
      setShowNewDialog(false);
      onOpenUpgrade(t('projects.limitReason', { limit: FREE_PROJECT_LIMIT }));
      return;
    }
    const trimmed = newProjectName.trim();
    if (!trimmed) {
      setNewProjectError(t('projects.errEmptyName'));
      return;
    }
    setShowNewDialog(false);
    setNewProjectName('');
    setNewProjectError(null);
    onCreateProject(trimmed);
  };

  const handleConfirmDelete = () => {
    if (!pendingDeleteProject) return;
    const id = pendingDeleteProject.id;
    setPendingDeleteProject(null);
    onDeleteProject(id);
  };

  const handleTemplateTap = (template: PresetProgram) => {
    const localized = getTemplateCopy(template.id, template.name, template.summary, lang);
    if (!hasVipAccess) {
      onOpenUpgrade(t('projects.templateLockReason', { name: localized.name }));
      return;
    }
    onCreateFromTemplate(template);
  };

  const projectUnit = projects.length === 1 ? t('projects.unitOne') : t('projects.unitMany');
  const ForwardChevron = isRtl ? ChevronLeft : ChevronRight;

  return (
    <div className="h-full w-full max-w-full overflow-hidden flex flex-col bg-[#131922] text-[#E8EAED]">
      {/* Top Header */}
      <header className="pt-safe w-full shrink-0 bg-[#19212C] border-b border-[#2B3644]">
        <div className="w-full max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onOpenProfile}
              aria-label={t('projects.openProfileAria')}
              title={t('projects.profileTitle')}
              className={`w-11 h-11 rounded-full bg-[#2B3644] hover:bg-[#364455] border border-[#3D4C5E] flex items-center justify-center text-sm font-bold text-white shrink-0 cursor-pointer transition-colors ${
                hasVipAccess ? 'vip-avatar-ring' : ''
              }`}
            >
              <span>{avatarInitial}</span>
            </button>
            <button
              type="button"
              onClick={onOpenProfile}
              aria-label={t('projects.openProfileAria')}
              title={t('projects.profileTitle')}
              className="min-w-0 text-start cursor-pointer"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <h1 className="text-sm sm:text-base font-bold tracking-tight text-white truncate">
                  {displayName}
                </h1>
                {isAdmin ? (
                  <BadgeCheck
                    className="w-[18px] h-[18px] shrink-0 text-white fill-[#828E9E]"
                    aria-label={t('profile.statusAdmin')}
                  >
                    <title>{t('profile.statusAdmin')}</title>
                  </BadgeCheck>
                ) : hasVipAccess ? (
                  <BadgeCheck
                    className="w-[18px] h-[18px] shrink-0 text-white fill-[#1D9BF0]"
                    aria-label={t('projects.vipActiveBadge')}
                  >
                    <title>{t('projects.vipActiveBadge')}</title>
                  </BadgeCheck>
                ) : null}
              </div>
              <p className="text-[11px] text-[#A7B0BC] truncate">
                <span dir="ltr">@{username}</span>
              </p>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenUpgrade()}
              className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition-colors ${
                vipStatus.source === 'permanent'
                  ? 'vip-badge-gold border'
                  : 'bg-[#2B3644] hover:bg-[#364455] text-white border border-[#3D4C5E]'
              }`}
            >
              <Crown
                className={`w-4 h-4 shrink-0 ${
                  vipStatus.source === 'permanent' ? 'text-[#F5C542]' : 'text-[#E8EAED]'
                }`}
              />
              <span>
                {vipStatus.source === 'permanent'
                  ? t('projects.vipActiveBadge')
                  : vipStatus.trialActive
                    ? t('projects.trialBadge', { days: vipStatus.remainingDays })
                    : t('projects.upgradeVipBtn')}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Projects Workspace */}
      <main className="flex-1 min-h-0 w-full overflow-y-auto overscroll-y-contain tia-scroll pb-safe">
        <div className="w-full max-w-4xl min-h-full mx-auto px-4 pt-6 pb-8 flex flex-col space-y-6">
          {/* 2. Heading Block + Prominent New Project Button */}
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-1.5 text-blue-300">
                <FolderKanban className="w-3.5 h-3.5 shrink-0" />
                <span className="text-[11px] font-bold tracking-wider uppercase">
                  {t('projects.sectionEyebrow')}
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                {t('projects.heading')}
              </h1>
              <p className="text-xs sm:text-sm text-[#A7B0BC] leading-snug">
                {t('projects.subheading')}
              </p>
            </div>

            <button
              type="button"
              onClick={openCreateDialog}
              className={`min-h-[46px] px-5 rounded-lg text-sm font-bold flex items-center justify-center gap-2 transition-colors active:scale-[0.98] shrink-0 whitespace-nowrap cursor-pointer border ${
                atFreeLimit
                  ? 'bg-[#1E2733] hover:bg-[#2B3644] text-amber-200 border-amber-400/55'
                  : 'bg-[#22C55E] hover:bg-[#1eb356] text-white border-[#22C55E] shadow-[0_0_16px_-5px_rgba(34,197,94,0.45)]'
              }`}
            >
              {atFreeLimit ? (
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <Plus className="w-4 h-4 shrink-0" />
              )}
              <span>{t('projects.newProject')}</span>
            </button>
          </div>

          {/* 3 & 4. Saved Projects Section + Project Cards */}
          <section aria-labelledby="saved-projects-heading" className="space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-[#2B3644] pb-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 id="saved-projects-heading" className="text-xs font-bold text-white truncate">
                  {t('projects.savedHeading')}
                </h2>
                <span
                  dir="ltr"
                  className="px-1.5 py-0.5 rounded bg-[#1E2733] border border-[#2B3644] text-[10px] font-mono font-bold text-[#E8EAED] tabular-nums shrink-0"
                >
                  {projects.length}
                </span>
              </div>
              <span
                className={`text-xs font-mono tabular-nums shrink-0 ${
                  hasVipAccess
                    ? 'text-amber-300'
                    : atFreeLimit
                      ? 'text-amber-300'
                      : 'text-[#A7B0BC]'
                }`}
              >
                {hasVipAccess
                  ? t('projects.unlimitedCount', {
                      count: projects.length,
                      unit: projectUnit,
                    })
                  : t('projects.freeCount', {
                      count: projects.length,
                      limit: FREE_PROJECT_LIMIT,
                    })}
              </span>
            </div>

            {projects.length === 0 ? (
              <div className="rounded-xl bg-[#1E2733] border border-dashed border-[#3D4C5E] p-6 text-center space-y-3">
                <div className="w-10 h-10 rounded-lg bg-[#19212C] border border-[#2B3644] flex items-center justify-center mx-auto">
                  <FolderKanban className="w-5 h-5 text-[#A7B0BC]" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-white font-semibold">
                    {t('projects.emptyTitle')}
                  </p>
                  <p className="text-xs text-[#A7B0BC]">
                    {t('projects.emptyHint')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateDialog}
                  className="min-h-[42px] px-4 rounded-lg bg-[#22C55E] hover:bg-[#1eb356] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>{t('projects.newProject')}</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {projects.map((proj) => {
                  const nwCount = proj.snapshot.networks.length;
                  const nwUnit =
                    nwCount === 1 ? t('projects.networkOne') : t('projects.networkMany');
                  const subtitleText =
                    nwCount === 0
                      ? t('projects.emptyProjectMeta')
                      : t('projects.nw1Prefix', {
                          title: localizeNetworkTitle(proj.snapshot.networks[0]?.title, 1, lang),
                        });
                  const updatedStr = formatDateTime(proj.updatedAt) || t('projects.savedLocally');

                  return (
                    <div
                      key={proj.id}
                      className="w-full min-h-[78px] p-3.5 rounded-xl bg-[#1E2733] border border-[#2B3644] hover:border-[#4A5A6D] flex items-center justify-between gap-2.5 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        className="flex-1 min-w-0 min-h-[48px] text-start flex items-center justify-between gap-2 cursor-pointer group focus:outline-none"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="text-sm font-bold text-white group-hover:text-blue-200 truncate transition-colors">
                            {proj.name}
                          </div>
                          <div className="text-xs text-[#E8EAED] truncate">
                            {subtitleText}
                          </div>
                          <div className="flex items-center flex-wrap gap-1.5 text-[11px] font-mono tabular-nums text-[#A7B0BC]">
                            <span>
                              {nwCount} {nwUnit}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{updatedStr}</span>
                          </div>
                        </div>
                        <ForwardChevron
                          className={`w-5 h-5 text-[#A7B0BC] group-hover:text-white shrink-0 transition-transform ${
                            isRtl ? 'group-hover:-translate-x-0.5' : 'group-hover:translate-x-0.5'
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => setPendingDeleteProject(proj)}
                        aria-label={t('projects.deleteAria', { name: proj.name })}
                        title={t('projects.deleteTitle', { name: proj.name })}
                        className="delete-button min-h-[44px] px-3 rounded-lg bg-[#EF4444] hover:opacity-90 text-white border border-[#EF4444] text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition-opacity"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{t('projects.delete')}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 5. Industrial Templates Library (VIP) */}
          <section aria-labelledby="templates-library-heading" className="space-y-3">
            <button
              type="button"
              onClick={() => setTemplatesOpen((open) => !open)}
              aria-expanded={templatesOpen}
              aria-controls="templates-library-panel"
              className="w-full min-h-[44px] flex items-center justify-between gap-2 border-b border-[#2B3644] pb-2 text-start cursor-pointer"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Layers className="w-4 h-4 text-[#E8EAED] shrink-0" />
                <h2 id="templates-library-heading" className="text-xs font-bold text-white truncate">
                  {t('projects.templatesHeading')}
                </h2>
                <span
                  dir="ltr"
                  className="px-1.5 py-0.5 rounded bg-[#1E2733] border border-[#2B3644] text-[10px] font-mono font-bold text-[#E8EAED] tabular-nums shrink-0"
                >
                  {INDUSTRIAL_TEMPLATES.length}
                </span>
              </span>
              <span className="flex items-center gap-2 shrink-0">
              <span
                className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold flex items-center gap-1 shrink-0 ${
                  hasVipAccess
                    ? 'bg-amber-500/15 border-amber-400/65 text-amber-300 shadow-[0_0_12px_-4px_rgba(245,158,11,0.4)]'
                    : 'bg-[#1E2733] border-[#2B3644] text-[#A7B0BC]'
                }`}
              >
                {hasVipAccess ? (
                  <Crown className="w-3 h-3 text-amber-400 shrink-0" />
                ) : (
                  <Lock className="w-3 h-3 shrink-0" />
                )}
                <span>
                  {hasVipAccess ? t('projects.vipUnlocked') : t('projects.vipLocked')}
                </span>
              </span>
                <ChevronDown
                  className={`w-4 h-4 text-[#A7B0BC] shrink-0 transition-transform duration-200 ${
                    templatesOpen ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </button>

            {templatesOpen && (
            <div id="templates-library-panel" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {INDUSTRIAL_TEMPLATES.map((tpl) => {
                const localized = getTemplateCopy(tpl.id, tpl.name, tpl.summary, lang);
                const tplNwUnit =
                  tpl.networks.length === 1
                    ? t('projects.networkOne')
                    : t('projects.networkMany');
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleTemplateTap(tpl)}
                    className="w-full min-h-[78px] p-3.5 rounded-xl bg-[#1E2733] hover:bg-[#28333F] border border-[#2B3644] hover:border-[#4A5A6D] text-start flex items-start justify-between gap-3 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="text-sm font-bold text-white flex items-center gap-1.5">
                        {!hasVipAccess && <Lock className="w-3.5 h-3.5 text-[#A7B0BC] shrink-0" />}
                        <span className="truncate">{localized.name}</span>
                      </div>
                      <p className="text-xs text-[#A7B0BC] leading-snug">
                        {localized.summary}
                      </p>
                      <div className="text-[11px] font-mono text-[#E8EAED] tabular-nums">
                        {tpl.networks.length} {tplNwUnit}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold shrink-0 flex items-center gap-1 ${
                        hasVipAccess
                          ? 'bg-[#2B3644] border-[#3D4C5E] text-white'
                          : 'bg-[#131922] border-[#2B3644] text-[#A7B0BC]'
                      }`}
                    >
                      {hasVipAccess ? (
                        <>
                          <Plus className="w-3.5 h-3.5 shrink-0" />
                          <span>{t('projects.useTemplate')}</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3 h-3 shrink-0" />
                          <span>{t('projects.vipTag')}</span>
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            )}
          </section>

          {/* App branding footer */}
          <footer className="mt-auto pt-10 text-center space-y-1">
            <p dir="ltr" className="text-xs font-bold tracking-tight text-[#E8EAED]">
              SIMATIC LAD Studio Mobile
            </p>
            <p className="text-[11px] text-[#A7B0BC]">
              {t('projects.workspaceSubtitle')}
            </p>
          </footer>
        </div>
      </main>

      {/* New Project Name Dialog */}
      {showNewDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-project-dialog-title"
          onClick={() => setShowNewDialog(false)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleCreateSubmit}
            onClick={(e) => e.stopPropagation()}
            noValidate
            className="w-full max-w-sm rounded-xl bg-[#1E2733] border border-[#2B3644] shadow-2xl p-4 space-y-4"
          >
            <div className="space-y-1">
              <h3
                id="new-project-dialog-title"
                className="text-sm font-bold text-white"
              >
                {t('projects.newProject')}
              </h3>
              <p className="text-xs text-[#A7B0BC]">
                {t('projects.newDialogSubtitle')}
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="new-project-name-input"
                className="block text-xs font-semibold text-[#E8EAED]"
              >
                {t('projects.projectNameLabel')}
              </label>
              <input
                id="new-project-name-input"
                type="text"
                autoFocus
                value={newProjectName}
                onChange={(e) => {
                  setNewProjectName(e.target.value);
                  if (newProjectError) setNewProjectError(null);
                }}
                placeholder={t('projects.projectNamePlaceholder')}
                className="w-full min-h-[48px] px-3 rounded-lg bg-[#131922] border border-[#2B3644] focus:border-[#E8EAED] focus:outline-none text-sm text-white placeholder:text-[#A7B0BC]"
              />
            </div>

            {newProjectError && (
              <div
                role="alert"
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#131922] border border-[#3D4C5E] text-xs font-medium text-[#E8EAED]"
              >
                <AlertCircle className="w-4 h-4 text-[#E8EAED] shrink-0" />
                <span>{newProjectError}</span>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowNewDialog(false)}
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-xs font-semibold cursor-pointer"
              >
                {t('projects.cancel')}
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-white border border-[#E8EAED] text-xs font-bold cursor-pointer"
              >
                {t('projects.create')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Project Dialog */}
      {pendingDeleteProject && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-project-dialog-title"
          onClick={() => setPendingDeleteProject(null)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl bg-[#1E2733] border border-[#2B3644] shadow-2xl p-4 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#2B3644] border border-[#3D4C5E] text-[#E8EAED] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3
                  id="delete-project-dialog-title"
                  className="text-sm font-bold text-white"
                >
                  {t('projects.deleteDialogTitle')}
                </h3>
                <p className="text-xs font-mono text-[#E8EAED] mt-0.5 break-words">
                  {pendingDeleteProject.name}
                </p>
              </div>
            </div>

            <p className="text-xs text-[#A7B0BC] leading-relaxed">
              {t('projects.deleteDialogBody')}
            </p>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteProject(null)}
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-xs font-semibold cursor-pointer"
              >
                {t('projects.cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="delete-button flex-1 min-h-[44px] px-3 rounded-lg bg-[#EF4444] hover:opacity-90 text-white border border-[#EF4444] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>{t('projects.delete')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
