import React, { useState } from 'react';
import { Bot, Send, ShieldAlert, CheckCircle2, XCircle, ArrowRight, Activity, HelpCircle, Layers } from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button, Input } from '../../components/ui/Button.js';
import { toast } from '../../components/ui/Feedback.js';
import { api } from '../../services/api.js';

export const AICommandCenter: React.FC = () => {
  const [prompt, setPrompt] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [isApproving, setIsApproving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt) return;

    setIsLoading(true);
    setError(null);
    const res = await api.submitAiCommand(prompt);
    setIsLoading(false);

    if (res.success && res.result) {
      setResult(res.result);
    } else {
      setError(res.error || 'AI analysis request failed');
    }
  };

  const handleApprove = async () => {
    if (!result?.interactionId) return;
    setIsApproving(true);
    const res = await api.approveAiAction(result.interactionId);
    setIsApproving(false);

    if (res.success) {
      toast.success(res.result?.message || 'Approval recorded.');
      setResult({ ...result, approvalStatus: 'approved' });
    } else {
      toast.error(res.error || 'Failed to approve action');
    }
  };

  return (
    <Shell
      portalType="operator"
      title="Network assistant"
      breadcrumbs={[{ label: 'AI Command' }]}
    >
      <div className="space-y-6 max-w-4xl mx-auto">
        {/* Prompt Inquiry Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-card space-y-4">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-brand-50 border border-brand-200 text-brand-600">
              <Bot className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Ask about your network</h3>
              <p className="text-xs text-slate-500">
                Checks your devices, alerts and fiber records for weak signal and offline customers.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex gap-3">
            <Input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Why are subscribers experiencing high latency on PON 0/1/2?"
              className="flex-1"
            />
            <Button type="submit" variant="primary" isLoading={isLoading}>
              <Send className="w-4 h-4 mr-1.5" />
              <span>Diagnose</span>
            </Button>
          </form>
        </div>

        {/* Diagnostic Results & Evidence Synthesis */}
        {result && (
          <div className="space-y-6 animate-fadeIn">
            {/* Multi-Domain Evidence Panel */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center space-x-2">
                  <Activity className="w-4 h-4 text-brand-600" />
                  <h4 className="text-sm font-semibold text-slate-900">What was found</h4>
                </div>
                <Badge variant="info">Confidence Score: {(result.confidenceScore * 100).toFixed(0)}%</Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                  <span className="text-slate-400">Affected Scope</span>
                  <p className="font-semibold text-slate-800">{result.evidence?.affectedScope}</p>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                  <span className="text-slate-400">Suspected Infrastructure</span>
                  <p className="font-semibold text-brand-600 font-mono">{result.evidence?.identifiedComponent || 'Not identified'}</p>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                  <span className="text-slate-400">Optical Power Profile</span>
                  <p className="font-semibold text-slate-800">{result.evidence?.opticalTrendSummary}</p>
                </div>
              </div>

              {/* Step-by-step Reasoning */}
              <div className="space-y-2 pt-2">
                <span className="text-xs font-semibold text-slate-700">How it was worked out</span>
                <div className="space-y-1.5 text-xs text-slate-700">
                  {result.reasoningSteps?.map((step: string, idx: number) => (
                    <div key={idx} className="flex items-start space-x-2.5 p-2 bg-slate-50 rounded-lg">
                      <span className="w-4 h-4 rounded-full bg-brand-100 text-brand-600 font-semibold flex items-center justify-center text-[11px] shrink-0">
                        {idx + 1}
                      </span>
                      <span>{step}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Proposed Remediation & Human Approval Gate */}
            <div className="bg-white border border-brand-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-900">What to do next</h4>
                {result.requiresHumanApproval && (
                  <Badge variant={result.approvalStatus === 'approved' ? 'success' : 'warning'} dot>
                    {result.approvalStatus === 'approved' ? 'Approved' : 'Needs approval'}
                  </Badge>
                )}
              </div>

              <div className="space-y-3">
                {result.recommendedActions?.map((action: any, idx: number) => (
                  <div
                    key={idx}
                    className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between"
                  >
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="font-semibold text-slate-900 text-xs">{action.description}</span>
                        {action.isPrivileged && <Badge variant="warning">Privileged Action</Badge>}
                      </div>
                      <p className="text-xs font-mono text-slate-400 mt-0.5">Action ID: {action.actionType}</p>
                    </div>

                    {action.isPrivileged && result.approvalStatus !== 'approved' && (
                      <Button
                        size="sm"
                        variant="primary"
                        isLoading={isApproving}
                        onClick={handleApprove}
                      >
                        <CheckCircle2 className="w-4 h-4 mr-1.5" />
                        <span>Approve</span>
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </Shell>
  );
};
