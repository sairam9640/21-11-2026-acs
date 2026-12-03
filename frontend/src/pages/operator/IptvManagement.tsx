import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Tv, RefreshCw, Radio, CheckCircle2, Globe } from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { StatCard } from '../../components/ui/StatCard.js';
import { DataTable, Column } from '../../components/ui/DataTable.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { api } from '../../services/api.js';

export const IptvManagement: React.FC = () => {
  const [devices, setDevices] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const navigate = useNavigate();

  const loadDevices = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.getDevices({ limit: 200 });
      if (res?.success) setDevices(res.devices || []);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  const iptvRows = useMemo(() => {
    return devices.map((d) => {
      const raw = d.rawParameters || {};
      const entries = Object.entries(raw);
      const multicastFlag = entries.some(
        ([k, v]) =>
          /igmp|iptv|multicast|other/i.test(k) ||
          /iptv|other|multicast/i.test(String(v || ''))
      );
      const vlanMatch = entries.find(([k]) => /VLANIDMark|VLANID/i.test(k));
      return {
        _id: d._id,
        serialNumber: d.serialNumber,
        macAddress: d.macAddress,
        modelName: d.modelName || d.manufacturer || 'ONT',
        status: d.status,
        hasIptvService: multicastFlag,
        vlanId: vlanMatch ? String(vlanMatch[1]) : '—',
        wanMode: d.wan?.mode || d.config?.connectionType || '—',
      };
    });
  }, [devices]);

  const filtered = iptvRows.filter((r) =>
    [r.serialNumber, r.macAddress, r.modelName, r.vlanId]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  );

  const iptvCount = iptvRows.filter((r) => r.hasIptvService).length;

  const columns: Column<any>[] = [
    {
      header: 'Device Serial',
      accessor: (r) => <span className="font-mono font-semibold text-[#0F172A]">{r.serialNumber}</span>,
    },
    {
      header: 'MAC Address',
      accessor: (r) => <span className="font-mono text-xs">{r.macAddress || '—'}</span>,
    },
    { header: 'Model', accessor: (r) => r.modelName },
    {
      header: 'IPTV / Multicast Service',
      accessor: (r) => (
        <Badge variant={r.hasIptvService ? 'success' : 'neutral'} dot>
          {r.hasIptvService ? 'Detected in TR-069' : 'Not Provisioned'}
        </Badge>
      ),
    },
    { header: 'Detected VLAN', accessor: (r) => <span className="font-mono text-xs">{r.vlanId}</span> },
    {
      header: 'Action',
      className: 'text-right',
      accessor: (r) => (
        <Button size="sm" variant="outline" onClick={() => navigate(`/operator/devices/${r._id}`)}>
          Configure WAN VLAN
        </Button>
      ),
    },
  ];

  return (
    <Shell
      portalType="operator"
      title="IPTV & Multicast WAN Service Matrix"
      subtitle="Inspect ONTs carrying IPTV / IGMP / Bridge VLAN services discovered via TR-069"
      breadcrumbs={[{ label: 'IPTV' }]}
      primaryAction={
        <Button size="sm" variant="secondary" icon={RefreshCw} isLoading={isLoading} onClick={loadDevices}>
          Refresh Fleet
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard title="Discovered ONTs" value={devices.length} icon={Radio} variant="sky" />
          <StatCard title="IPTV / Multicast Active" value={iptvCount} icon={Tv} variant="emerald" />
          <StatCard title="Online ONTs" value={devices.filter((d) => d.status === 'online').length} icon={CheckCircle2} variant="purple" />
        </div>

        <DataTable
          title="Subscriber ONT IPTV / Multicast Readiness"
          subtitle="Discovered from real WAN & IGMP TR-069 parameters; configure dedicated bridge/IPTV WAN profiles per ONT."
          headerIcon={<Globe className="w-4 h-4 text-[#2563EB]" />}
          columns={columns}
          data={filtered}
          keyExtractor={(r) => r._id}
          isLoading={isLoading}
          searchable
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search serial, MAC, VLAN..."
          pageSize={20}
        />
      </div>
    </Shell>
  );
};
