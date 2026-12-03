import React from 'react';
import { useNavigate } from 'react-router-dom';
import { HelpCircle, ShieldCheck, Radio, Terminal, BookOpen, ArrowRight } from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { Card } from '../../components/ui/Card.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';

export const HelpSupport: React.FC = () => {
  const navigate = useNavigate();

  const faultReference = [
    { code: '9001', label: 'Request Denied', note: 'CPE rejected parameter or action due to read-only state.' },
    { code: '9003', label: 'Invalid Arguments', note: 'Value format mismatch (e.g., invalid VLAN or security key).' },
    { code: '9005', label: 'Invalid Parameter Name', note: 'Protected by ACS GPN confirmed parameter guard.' },
    { code: '9010–9019', label: 'File Transfer / Time Window Faults', note: 'CWMP v1.1/v1.3 Download / ScheduleDownload error.' },
    { code: '9020–9032', label: 'Multicast / Cancel / Software Module Faults', note: 'TR-069 Amendment 4 Execution Environment & DU state faults.' },
  ];

  return (
    <Shell
      portalType="operator"
      title="Help & TR-069 Operations Guide"
      subtitle="CWMP connectivity checklist, TR-069 Issue 1 Amendment 4 fault codes, and NOC escalation tools"
      breadcrumbs={[{ label: 'Help & Support' }]}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-6 p-5 space-y-4">
          <div className="flex items-center space-x-2">
            <Radio className="w-5 h-5 text-[#2563EB]" />
            <h3 className="text-sm font-semibold text-[#0F172A]">ONT CWMP Provisioning Checklist</h3>
          </div>
          <ul className="space-y-2.5 text-xs text-[#334155]">
            <li className="flex items-start space-x-2">
              <Badge variant="info">Port 9090</Badge>
              <span>Recommended alternate CWMP listener (<code className="font-mono">:9090/tr069/&lt;tenant&gt;</code>).</span>
            </li>
            <li className="flex items-start space-x-2">
              <Badge variant="info">Port 7547</Badge>
              <span>Standard TR-069 CWMP TCP listener (<code className="font-mono">:7547/tr069/&lt;tenant&gt;</code>).</span>
            </li>
            <li className="flex items-start space-x-2">
              <Badge variant="success">Port 80 /tr069</Badge>
              <span>HTTP reverse proxy route through Nginx directly to CWMP backend.</span>
            </li>
            <li className="pt-1 text-[#64748B]">
              Ensure Periodic Inform Interval is configured (`1800s`–`3600s` recommended); offline reconciliation protects ONTs up to `max(2h, 3x interval + 300s)`.
            </li>
          </ul>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button size="sm" variant="primary" icon={Terminal} onClick={() => navigate('/operator/tr069/overview')}>
              Open TR-069 Endpoints
            </Button>
            <Button size="sm" variant="outline" icon={ShieldCheck} onClick={() => navigate('/operator/ai')}>
              Launch AI NOC Assistant
            </Button>
          </div>
        </Card>

        <Card className="lg:col-span-6 p-5 space-y-4">
          <div className="flex items-center space-x-2">
            <BookOpen className="w-5 h-5 text-[#8B5CF6]" />
            <h3 className="text-sm font-semibold text-[#0F172A]">TR-069 CWMP Fault Code Reference (v1.0–v1.3)</h3>
          </div>
          <div className="divide-y divide-[#EEF2F7]">
            {faultReference.map((f) => (
              <div key={f.code} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                <div>
                  <span className="font-mono font-bold text-[#0F172A]">Fault {f.code}</span>
                  <span className="mx-1.5 text-[#CBD5E1]">·</span>
                  <span className="font-semibold text-[#334155]">{f.label}</span>
                  <p className="text-[11px] text-[#64748B] mt-0.5">{f.note}</p>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#CBD5E1] shrink-0 mt-1" />
              </div>
            ))}
          </div>
        </Card>
      </div>
    </Shell>
  );
};
