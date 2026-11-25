import React from 'react';
import type { AppLanguage, HealthProfileOption } from '../types';
import { PROFILE_LABELS } from '../i18n';
import { UserCheck } from 'lucide-react';

interface ProfileBarProps {
  profiles: HealthProfileOption[];
  language: AppLanguage;
  onEdit?: () => void;
}

export const ProfileBar: React.FC<ProfileBarProps> = ({ profiles, language, onEdit }) => {
  const active = profiles.length > 0 ? profiles : (['None'] as HealthProfileOption[]);

  return (
    <div className="hc-surface flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
        <span className="font-semibold text-slate-700">Profile:</span>
        <span className="text-slate-900 font-medium">
          {active.map((p) => PROFILE_LABELS[language][p]).join(' · ')}
        </span>
      </div>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 underline underline-offset-2 min-h-[36px] px-2 whitespace-nowrap shrink-0"
          aria-label="Change health profile"
        >
          Change
        </button>
      )}
    </div>
  );
};
