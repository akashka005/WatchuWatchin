import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, Check, Film, RefreshCw, X } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';

export type GlassLevel = 'clear' | 'frosted' | 'dense';

interface GlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  level?: GlassLevel;
  rounded?: 'sm' | 'md' | 'lg' | 'xl' | 'pill';
}

const levelClassMap: Record<GlassLevel, string> = {
  clear: 'glass-clear',
  frosted: 'glass-frosted',
  dense: 'glass-dense',
};

const radiusMap = {
  sm: 'rounded-xl',
  md: 'rounded-2xl',
  lg: 'rounded-3xl',
  xl: 'rounded-[28px]',
  pill: 'rounded-full',
};

export const GlassSurface: React.FC<GlassSurfaceProps> = ({
  level = 'frosted',
  rounded = 'lg',
  className = '',
  children,
  ...rest
}) => (
  <div className={`${levelClassMap[level]} ${radiusMap[rounded]} ${className}`} {...rest}>
    {children}
  </div>
);

export const GlassPanel: React.FC<GlassSurfaceProps> = ({
  level = 'frosted',
  rounded = 'lg',
  className = '',
  children,
  ...rest
}) => (
  <GlassSurface level={level} rounded={rounded} className={`p-5 sm:p-6 ${className}`} {...rest}>
    {children}
  </GlassSurface>
);

export const GlassCard: React.FC<GlassSurfaceProps> = ({
  level = 'frosted',
  rounded = 'lg',
  className = '',
  children,
  ...rest
}) => (
  <GlassSurface
    level={level}
    rounded={rounded}
    className={`transition-transform duration-150 ease-out hover:-translate-y-0.5 ${className}`}
    {...rest}
  >
    {children}
  </GlassSurface>
);

interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'pearl' | 'clear' | 'frosted' | 'ghost' | 'match' | 'pass';
  size?: 'sm' | 'md' | 'lg' | 'icon';
}

export const GlassButton: React.FC<GlassButtonProps> = ({
  variant = 'clear',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...rest
}) => {
  const variantClasses: Record<NonNullable<GlassButtonProps['variant']>, string> = {
    pearl: 'btn-starlight active:scale-[0.98] font-medium',
    clear:
      'glass-clear text-zinc-100 hover:bg-white/10 hover:border-white/20 active:scale-[0.98] font-medium',
    frosted:
      'glass-frosted text-zinc-100 hover:bg-white/12 active:scale-[0.98] font-medium',
    ghost:
      'bg-transparent text-zinc-300 hover:text-white hover:bg-white/8 active:scale-[0.98] font-medium',
    match:
      'bg-emerald-400 text-zinc-950 hover:bg-emerald-300 active:scale-[0.98] border border-emerald-300/60 font-semibold',
    pass:
      'bg-rose-400 text-zinc-950 hover:bg-rose-300 active:scale-[0.98] border border-rose-300/60 font-semibold',
  };

  const sizeClasses: Record<NonNullable<GlassButtonProps['size']>, string> = {
    sm: 'px-3.5 py-1.5 text-xs min-h-[34px] rounded-full gap-1.5',
    md: 'px-4.5 py-2 text-sm min-h-[40px] rounded-full gap-2',
    lg: 'px-6 py-2.5 text-sm min-h-[44px] rounded-full gap-2',
    icon: 'size-10 p-0 rounded-full justify-center',
  };

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center whitespace-nowrap shrink-0 transition-[transform,opacity,background-color,border-color] duration-150 ease-out cursor-pointer [-webkit-tap-highlight-color:transparent] disabled:opacity-45 disabled:cursor-not-allowed ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};

interface GlassInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helper?: string;
}

export const GlassInput: React.FC<GlassInputProps> = ({
  label,
  error,
  helper,
  id,
  className = '',
  ...rest
}) => {
  const inputId =
    id || (label ? `ww-input-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);
  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-zinc-200">
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`w-full rounded-xl bg-white/[0.05] border border-white/20 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:bg-white/[0.08] focus:border-white/60 focus:outline-none transition-colors duration-150 ${className}`}
        aria-invalid={Boolean(error)}
        {...rest}
      />
      {error ? (
        <p role="alert" className="text-xs text-rose-300 font-medium text-pretty">
          {error}
        </p>
      ) : helper ? (
        <p className="text-xs text-zinc-400 text-pretty">{helper}</p>
      ) : null}
    </div>
  );
};

export const GlassDivider: React.FC<{ className?: string; vertical?: boolean }> = ({
  className = '',
  vertical = false,
}) =>
  vertical ? (
    <div className={`w-px h-5 bg-white/15 shrink-0 ${className}`} aria-hidden="true" />
  ) : (
    <hr className={`border-0 h-px bg-white/12 w-full ${className}`} />
  );

export const ParticipantAvatar: React.FC<{
  initials: string;
  name: string;
  tone?: string;
  isOnline?: boolean;
  isHost?: boolean;
  size?: 'sm' | 'md' | 'lg';
}> = ({ initials, name, tone = '#27272a', isOnline, isHost, size = 'md' }) => {
  const dims =
    size === 'sm' ? 'size-8 text-[11px]' : size === 'lg' ? 'size-12 text-sm' : 'size-10 text-xs';

  return (
    <div className="relative inline-flex shrink-0" title={isHost ? `${name} (Host)` : name}>
      <div
        className={`${dims} rounded-full flex items-center justify-center font-semibold text-white border ${
          isHost ? 'border-zinc-200' : 'border-white/25'
        } select-none`}
        style={{ backgroundColor: tone }}
        aria-label={name}
      >
        {initials}
      </div>
      {isOnline !== undefined && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border border-zinc-950 ${
            isOnline ? 'bg-emerald-400' : 'bg-zinc-600'
          }`}
          aria-label={isOnline ? `${name} online` : `${name} offline`}
        />
      )}
    </div>
  );
};

export const EmptyState: React.FC<{
  headline: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ headline, description, actionLabel, onAction }) => (
  <GlassPanel level="frosted" className="py-12 px-6 text-center max-w-md mx-auto">
    <div className="size-11 rounded-full glass-clear mx-auto mb-4 flex items-center justify-center text-zinc-200">
      <Film className="size-5 stroke-[1.75]" />
    </div>
    <h3 className="font-display italic text-2xl font-semibold text-white text-balance mb-1.5">
      {headline}
    </h3>
    <p className="text-sm text-zinc-400 text-pretty mb-6">{description}</p>
    {actionLabel && onAction && (
      <GlassButton variant="pearl" onClick={onAction}>
        {actionLabel}
      </GlassButton>
    )}
  </GlassPanel>
);

export const ErrorState: React.FC<{
  headline?: string;
  description: string;
  onRetry?: () => void;
}> = ({ headline = 'The projector broke.', description, onRetry }) => (
  <GlassPanel level="dense" className="py-10 px-6 text-center max-w-md mx-auto">
    <div className="size-11 rounded-full bg-rose-500/15 border border-rose-400/35 mx-auto mb-4 flex items-center justify-center text-rose-300">
      <AlertCircle className="size-5 stroke-[1.75]" />
    </div>
    <h3 className="font-display italic text-2xl font-semibold text-white text-balance mb-1.5">
      {headline}
    </h3>
    <p className="text-sm text-zinc-400 text-pretty mb-5">{description}</p>
    {onRetry && (
      <GlassButton variant="pearl" onClick={onRetry}>
        <RefreshCw className="size-4 stroke-[1.75]" />
        Try again
      </GlassButton>
    )}
  </GlassPanel>
);

/**
 * Accessible AlertDialog for destructive or irreversible actions (baseline-ui rule).
 */
export const ConfirmAlertDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm overscroll-contain"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="ww-alert-title"
          aria-describedby="ww-alert-desc"
          onClick={onCancel}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            className="glass-dense rounded-2xl max-w-sm w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h2 id="ww-alert-title" className="text-base font-semibold text-white text-balance">
                {title}
              </h2>
              <p id="ww-alert-desc" className="text-xs text-zinc-400 text-pretty leading-relaxed">
                {description}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <GlassButton variant="clear" size="sm" onClick={onCancel}>
                {cancelLabel}
              </GlassButton>
              <GlassButton variant="pass" size="sm" onClick={onConfirm}>
                {confirmLabel}
              </GlassButton>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export const ToastRegion: React.FC = () => {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  return (
    <div
      className="fixed right-4 md:right-6 z-50 flex flex-col gap-2 pointer-events-none"
      style={{ bottom: 'calc(5rem + env(safe-area-inset-bottom, 0px))' }}
      aria-live="polite"
      aria-label="Notifications"
    >
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="pointer-events-auto glass-dense rounded-full pl-3.5 pr-3 py-2 flex items-center gap-2.5 text-xs font-medium text-white max-w-xs"
          >
            {toast.tone === 'match' && (
              <span className="size-4 rounded-full bg-emerald-400 text-zinc-950 flex items-center justify-center shrink-0">
                <Check className="size-3 stroke-[2.25]" />
              </span>
            )}
            <span className="leading-snug text-pretty">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="p-0.5 text-zinc-400 hover:text-white cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="size-3.5 stroke-[1.75]" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};
