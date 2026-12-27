import React from 'react';
import { AlertTriangle, ShieldAlert, RefreshCw, Clock, Inbox, Loader2 } from 'lucide-react';

export interface StateWrapperProps {
  isLoading?: boolean;
  isEmpty?: boolean;
  hasData?: boolean;
  emptyTitle?: string;
  emptyMessage?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  error?: string | null;
  correlationId?: string;
  onRetry?: () => void;
  isPermissionDenied?: boolean;
  permissionRequired?: string;
  pendingCommand?: {
    status: 'queued' | 'sent' | 'verifying' | 'success' | 'failed';
    action: string;
    correlationId?: string;
  } | null;
  lastUpdated?: Date | string | null;
  onRefresh?: () => void;
  children: React.ReactNode;
}

export const StateWrapper: React.FC<StateWrapperProps> = ({
  isLoading,
  isEmpty,
  hasData,
  emptyTitle = 'No data available',
  emptyMessage = 'There are currently no records matching this view.',
  emptyActionLabel,
  onEmptyAction,
  error,
  correlationId,
  onRetry,
  isPermissionDenied,
  permissionRequired,
  pendingCommand,
  lastUpdated,
  onRefresh,
  children,
}) => {
  // If data already exists, treat loading as non-blocking background refresh
  const hasExistingData = hasData !== undefined ? hasData : (isEmpty === false);
  const isBackgroundUpdating = Boolean(isLoading && hasExistingData);

  // 1. Initial Loading State — Only block the screen if there is no data at all yet
  if (isLoading && !hasExistingData) {
    return (
      <div className="w-full p-8 flex flex-col items-center justify-center min-h-[300px] space-y-4 bg-white border border-slate-200 rounded-xl shadow-xs animate-fadeIn">
        <Loader2 className="w-8 h-8 text-brand-600 animate-spin" />
        <p className="text-slate-500 text-sm font-medium animate-pulse">Loading…</p>
        <div className="w-full max-w-md space-y-3 pt-4">
          <div className="h-4 bg-slate-100 rounded animate-pulse w-3/4"></div>
          <div className="h-4 bg-slate-100 rounded animate-pulse w-full"></div>
          <div className="h-4 bg-slate-100 rounded animate-pulse w-5/6"></div>
        </div>
      </div>
    );
  }

  // 2. Permission Denied State
  if (isPermissionDenied) {
    return (
      <div className="w-full p-8 flex flex-col items-center justify-center min-h-[320px] bg-white border border-amber-200 rounded-xl text-center space-y-3 shadow-xs">
        <div className="w-12 h-12 rounded-full bg-amber-50 flex items-center justify-center text-amber-500">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-semibold text-slate-900">Access Restricted</h3>
        <p className="text-sm text-slate-500 max-w-md">
          Your current user role does not possess the capability required to view or execute this resource.
          {permissionRequired && <span className="block mt-1 font-mono text-xs text-amber-700">Required: {permissionRequired}</span>}
        </p>
      </div>
    );
  }

  // 3. Error State with Retry & Correlation ID (only block screen if no data to display)
  if (error && !hasExistingData) {
    return (
      <div className="w-full p-8 flex flex-col items-center justify-center min-h-[320px] bg-white border border-rose-200 rounded-xl text-center space-y-3 shadow-xs">
        <div className="w-12 h-12 rounded-full bg-rose-50 flex items-center justify-center text-rose-600">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-semibold text-slate-900">Unable to Load Data</h3>
        <p className="text-sm text-slate-500 max-w-md">{error}</p>
        {correlationId && (
          <p className="text-xs font-mono text-slate-400">Ref ID: {correlationId}</p>
        )}
        {onRetry && (
          <button
            onClick={onRetry}
            className="mt-2 inline-flex items-center space-x-2 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-sm font-medium transition shadow-xs"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Retry Request</span>
          </button>
        )}
      </div>
    );
  }

  // 4. Empty State
  if (isEmpty && !isLoading) {
    return (
      <div className="w-full p-12 flex flex-col items-center justify-center min-h-[320px] bg-white border border-slate-200 rounded-xl text-center space-y-3 shadow-xs">
        <div className="w-12 h-12 rounded-full bg-slate-50 flex items-center justify-center text-slate-400">
          <Inbox className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-semibold text-slate-900">{emptyTitle}</h3>
        <p className="text-sm text-slate-500 max-w-md">{emptyMessage}</p>
        {emptyActionLabel && onEmptyAction && (
          <button
            onClick={onEmptyAction}
            className="mt-3 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-sm font-medium transition shadow-xs"
          >
            {emptyActionLabel}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative w-full transition-opacity duration-200">
      {/* Sleek top indeterminate progress indicator during background updates */}
      {isBackgroundUpdating && (
        <div className="absolute top-0 left-0 right-0 z-30 h-0.5 overflow-hidden rounded-t-lg bg-brand-100">
          <div className="h-full w-full animate-pulse bg-brand-600" />
        </div>
      )}

      {/* 5. Pending Command Banner / Progress */}
      {pendingCommand && (
        <div className="mb-4 p-3 bg-brand-50 border border-brand-200 rounded-lg flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <Loader2 className="w-5 h-5 text-brand-600 animate-spin" />
            <div>
              <p className="text-sm font-medium text-brand-800">
                Command: <span className="font-mono">{pendingCommand.action}</span>
              </p>
              <p className="text-xs text-slate-500">
                Status: <span className="capitalize font-semibold text-brand-600">{pendingCommand.status}</span>
                {pendingCommand.status === 'verifying' && ' (Reading back device parameters...)'}
              </p>
            </div>
          </div>
          {pendingCommand.correlationId && (
            <span className="text-xs font-mono text-slate-400">{pendingCommand.correlationId}</span>
          )}
        </div>
      )}

      {/* 6. Stale Data Freshness Indicator */}
      {lastUpdated && (
        <div className="flex items-center justify-end space-x-2 text-xs text-slate-500 mb-2">
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          <span>Last synchronized: {new Date(lastUpdated).toLocaleTimeString()}</span>
          {onRefresh && (
            <button
              onClick={onRefresh}
              className="p-1 hover:text-slate-900 text-slate-500 transition"
              title="Refresh live data"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {/* Actual View Content */}
      {children}
    </div>
  );
};
