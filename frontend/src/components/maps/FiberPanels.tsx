import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../services/api.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { Button, Input } from '../ui/Button.js';
import { Modal } from '../ui/Modal.js';

type Point = { lat: number; lng: number };

/** Picks the text for the language on screen. */
export const useText = () => {
  const { lang } = useLanguage();
  return (en: string, te: string) => (lang === 'te' ? te : en);
};

export const BOX_KINDS: Array<[string, string, string]> = [
  ['PRIMARY_SPLITTER', 'Splitter', 'స్ప్లిటర్'],
  ['SECONDARY_SPLITTER', 'Second splitter', 'రెండో స్ప్లిటర్'],
  ['FAT_NAP_BOX', 'Customer box (FAT)', 'కస్టమర్ బాక్స్ (FAT)'],
  ['JOINT_BOX', 'Joint box', 'జాయింట్ బాక్స్'],
  ['CENTRAL_OFFICE', 'Office', 'ఆఫీస్'],
  ['MANHOLE', 'Manhole', 'మ్యాన్‌హోల్'],
  ['POLE', 'Pole', 'స్తంభం'],
];
const CONDITIONS: Array<[string, string, string]> = [
  ['healthy', 'Working', 'పనిచేస్తోంది'],
  ['attenuated', 'Weak signal', 'సిగ్నల్ తక్కువ'],
  ['cut', 'Cut', 'కట్ అయింది'],
  ['fault', 'Faulty', 'పాడైంది'],
  ['maintenance', 'Under repair', 'రిపేర్‌లో ఉంది'],
  ['planned', 'Planned', 'ప్లాన్‌లో ఉంది'],
];
const CORES = ['Blue', 'Orange', 'Green', 'Brown', 'Slate', 'White', 'Red', 'Black', 'Yellow', 'Violet', 'Rose', 'Aqua'];
const coreName = (n: number) => `${n} · ${CORES[(n - 1) % 12]}${n > 12 ? ` (tube ${Math.floor((n - 1) / 12) + 1})` : ''}`;
const ref = (v: any) => (v ? String(v._id ?? v) : '');

const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement> & { label: string }> = ({ label, children, ...rest }) => (
  <label className="block w-full">
    <span className="mb-1.5 block text-sm font-medium text-slate-700">{label}</span>
    <select {...rest} className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg">{children}</select>
  </label>
);
const Problem: React.FC<{ text: string }> = ({ text }) =>
  text ? <p role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">{text}</p> : null;

/** Runs a save, keeps the form open and shows why when the server refuses. */
const useSave = (onDone: (message: string) => void) => {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const save = async (work: () => Promise<any>) => {
    setBusy(true);
    setProblem('');
    try {
      const res = await work();
      if (!res?.success) throw new Error(res?.error || 'Could not save. Try again.');
      onDone(res.warning ? `${res.message} ${res.warning}` : res.message || 'Saved');
    } catch (err: any) {
      setProblem(err?.message || 'Could not save. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return { busy, problem, save };
};

export const BoxForm: React.FC<{ box?: any; place?: Point | null; data: any; onClose: () => void; onSaved: (message: string) => void }> = ({ box, place, data, onClose, onSaved }) => {
  const tt = useText();
  const { busy, problem, save } = useSave(onSaved);
  const [form, setForm] = useState({
    nodeCode: box?.code || '',
    name: box?.name || '',
    type: box?.type || 'FAT_NAP_BOX',
    splitterRatio: String(box?.splitterRatio || ''),
    totalCapacity: String(box?.totalCapacity || 8),
    fedFrom: box?.upstreamNodeId ? `n:${box.upstreamNodeId}` : box?.ponPortId ? `p:${box.ponPortId}` : box?.oltId ? `o:${box.oltId}` : '',
    upstreamPortNumber: String(box?.upstreamPortNumber || ''),
    slackMeters: String(box?.slackMeters || ''),
    lat: String(place?.lat ?? (box?.hasGps ? box.lat : '')),
    lng: String(place?.lng ?? (box?.hasGps ? box.lng : '')),
    status: box?.status || 'healthy',
    notes: box?.notes || '',
  });
  const set = (key: keyof typeof form) => (e: any) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const [locating, setLocating] = useState('');
  const isSplitter = form.type.includes('SPLITTER');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const [kind, id] = form.fedFrom.split(':');
    save(() => {
      const payload: any = {
        nodeCode: form.nodeCode,
        name: form.name,
        type: form.type,
        splitterRatio: Number(form.splitterRatio) || null,
        totalCapacity: isSplitter ? Number(form.splitterRatio) || undefined : Number(form.totalCapacity),
        upstreamNodeId: kind === 'n' ? id : null,
        upstreamPortNumber: kind === 'n' && form.upstreamPortNumber ? Number(form.upstreamPortNumber) : null,
        ponPortId: kind === 'p' ? id : null,
        ...(kind === 'p' ? {} : { oltId: kind === 'o' ? id : null }),
        slackMeters: form.slackMeters || 0,
        status: form.status,
        notes: form.notes,
        ...(form.lat && form.lng ? { location: { lat: Number(form.lat), lng: Number(form.lng) } } : {}),
      };
      return box ? api.updateFiberNode(box.id, payload) : api.createFiberNode(payload);
    });
  };
  const useGps = () => {
    if (!navigator.geolocation || !window.isSecureContext) return setLocating(tt('GPS works only on the https address. Click the map instead.', 'GPS https అడ్రస్‌లో మాత్రమే పనిచేస్తుంది. మ్యాప్‌పై క్లిక్ చేయండి.'));
    setLocating('…');
    navigator.geolocation.getCurrentPosition(
      (pos) => { setForm((f) => ({ ...f, lat: pos.coords.latitude.toFixed(6), lng: pos.coords.longitude.toFixed(6) })); setLocating(`± ${Math.round(pos.coords.accuracy)} m`); },
      () => setLocating(tt('Location not available. Click the map instead.', 'లొకేషన్ రాలేదు. మ్యాప్‌పై క్లిక్ చేయండి.')),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <Modal isOpen onClose={onClose} title={box ? tt('Edit box', 'బాక్స్ మార్చండి') : tt('Add a box or splitter', 'బాక్స్ లేదా స్ప్లిటర్ పెట్టండి')} maxWidth="lg">
      <form onSubmit={submit} className="space-y-3 max-h-[70vh] overflow-y-auto pr-1">
        <Problem text={problem} />
        <div className="grid grid-cols-2 gap-3">
          <Select label={tt('Kind', 'రకం')} value={form.type} onChange={set('type')}>
            {BOX_KINDS.map(([value, en, te]) => <option key={value} value={value}>{tt(en, te)}</option>)}
          </Select>
          <Select label={isSplitter ? tt('Split', 'స్ప్లిట్') : tt('Splitter inside', 'లోపల స్ప్లిటర్')} value={form.splitterRatio} onChange={set('splitterRatio')} required={isSplitter}>
            <option value="">{isSplitter ? tt('Choose', 'ఎంచుకోండి') : tt('None', 'లేదు')}</option>
            {[2, 4, 8, 16, 32, 64].map((n) => <option key={n} value={n}>1:{n}</option>)}
          </Select>
          <Input label={tt('Code', 'కోడ్')} placeholder="FAT-01" value={form.nodeCode} onChange={set('nodeCode')} required />
          <Input label={tt('Name', 'పేరు')} value={form.name} onChange={set('name')} required />
        </div>
        <Select label={tt('Fibre comes from', 'ఫైబర్ ఎక్కడి నుంచి వస్తుంది')} value={form.fedFrom} onChange={set('fedFrom')}>
          <option value="">{tt('Not entered yet', 'ఇంకా పెట్టలేదు')}</option>
          <optgroup label={tt('Boxes', 'బాక్సులు')}>
            {(data?.nodes || []).filter((n: any) => n.id !== box?.id).map((n: any) => <option key={n.id} value={`n:${n.id}`}>{n.code} — {n.name}</option>)}
          </optgroup>
          <optgroup label={tt('OLT ports', 'OLT పోర్టులు')}>
            {(data?.pons || []).map((p: any) => <option key={p.id} value={`p:${p.id}`}>{(data?.olts || []).find((o: any) => o.id === p.oltId)?.name || 'OLT'} — PON {p.portIdentifier}</option>)}
          </optgroup>
          <optgroup label={tt('OLT, port not known', 'OLT, పోర్టు తెలియదు')}>
            {(data?.olts || []).map((o: any) => <option key={o.id} value={`o:${o.id}`}>{o.name}</option>)}
          </optgroup>
        </Select>
        <div className="grid grid-cols-2 gap-3">
          {form.fedFrom.startsWith('n:') && <Input label={tt('Output of that box', 'ఆ బాక్స్ అవుట్‌పుట్ నంబర్')} type="number" min={1} value={form.upstreamPortNumber} onChange={set('upstreamPortNumber')} />}
          {!isSplitter && <Input label={tt('Number of ports', 'పోర్టుల సంఖ్య')} type="number" min={1} max={1024} value={form.totalCapacity} onChange={set('totalCapacity')} />}
          <Input label={tt('Cable coiled here (m)', 'ఇక్కడ చుట్టిన కేబుల్ (మీ)')} type="number" min={0} value={form.slackMeters} onChange={set('slackMeters')} />
          <Select label={tt('Condition', 'స్థితి')} value={form.status} onChange={set('status')}>
            {CONDITIONS.filter(([v]) => !['cut', 'attenuated'].includes(v)).map(([v, en, te]) => <option key={v} value={v}>{tt(en, te)}</option>)}
          </Select>
          <Input label={tt('Latitude', 'అక్షాంశం')} value={form.lat} onChange={set('lat')} />
          <Input label={tt('Longitude', 'రేఖాంశం')} value={form.lng} onChange={set('lng')} />
        </div>
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Button type="button" size="sm" variant="secondary" onClick={useGps}>{tt('Use my location', 'నా లొకేషన్ వాడు')}</Button>{locating}
        </div>
        <Input label={tt('Note', 'నోట్')} value={form.notes} onChange={set('notes')} />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>{tt('Cancel', 'వద్దు')}</Button>
          <Button type="submit" isLoading={busy}>{tt('Save', 'సేవ్')}</Button>
        </div>
      </form>
    </Modal>
  );
};

export interface CableDraft { points: Point[]; from: string; to: string; length: number }

export const CableForm: React.FC<{ cable?: any; draft?: CableDraft; data: any; onClose: () => void; onSaved: (message: string) => void }> = ({ cable, draft, data, onClose, onSaved }) => {
  const tt = useText();
  const { busy, problem, save } = useSave(onSaved);
  const [form, setForm] = useState({
    cableCode: cable?.code || '',
    name: cable?.name || '',
    category: cable?.category || 'DISTRIBUTION',
    totalCores: String(cable?.totalCores || 12),
    liveCores: String(cable?.liveCores || 0),
    lengthMeters: String(cable?.lengthMeters || draft?.length || ''),
    from: draft?.from || (cable?.fromOltId ? `o:${cable.fromOltId}` : ref(cable?.fromNodeId) && `n:${ref(cable.fromNodeId)}`) || '',
    to: draft?.to || ref(cable?.toNodeId),
    status: cable?.status || 'healthy',
  });
  const set = (key: keyof typeof form) => (e: any) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const [kind, id] = form.from.split(':');
    const payload: any = {
      cableCode: form.cableCode, name: form.name, category: form.category, status: form.status,
      totalCores: Number(form.totalCores), liveCores: Number(form.liveCores), lengthMeters: form.lengthMeters,
      fromNodeId: kind === 'n' ? id : null, fromOltId: kind === 'o' ? id : null, toNodeId: form.to || null,
      ...(draft ? { coordinates: draft.points } : {}),
    };
    save(() => (cable ? api.updateFiberSegment(cable.id, payload) : api.createFiberSegment(payload)));
  };
  return (
    <Modal isOpen onClose={onClose} title={cable ? tt('Edit cable', 'కేబుల్ మార్చండి') : tt('Save cable', 'కేబుల్ సేవ్ చేయండి')} maxWidth="lg">
      <form onSubmit={submit} className="space-y-3 max-h-[70vh] overflow-y-auto pr-1">
        <Problem text={problem} />
        <div className="grid grid-cols-2 gap-3">
          <Input label={tt('Code', 'కోడ్')} placeholder="CAB-01" value={form.cableCode} onChange={set('cableCode')} required />
          <Input label={tt('Name', 'పేరు')} value={form.name} onChange={set('name')} required />
          <Select label={tt('Starts at (OLT side)', 'మొదలు (OLT వైపు)')} value={form.from} onChange={set('from')}>
            <option value="">{tt('Choose', 'ఎంచుకోండి')}</option>
            {(data?.olts || []).map((o: any) => <option key={o.id} value={`o:${o.id}`}>{o.name} (OLT)</option>)}
            {(data?.nodes || []).map((n: any) => <option key={n.id} value={`n:${n.id}`}>{n.code} — {n.name}</option>)}
          </Select>
          <Select label={tt('Ends at', 'చివర')} value={form.to} onChange={set('to')}>
            <option value="">{tt('Choose', 'ఎంచుకోండి')}</option>
            {(data?.nodes || []).map((n: any) => <option key={n.id} value={n.id}>{n.code} — {n.name}</option>)}
          </Select>
          <Select label={tt('Kind', 'రకం')} value={form.category} onChange={set('category')}>
            <option value="FEEDER">{tt('Main cable', 'మెయిన్ కేబుల్')}</option>
            <option value="DISTRIBUTION">{tt('Area cable', 'ఏరియా కేబుల్')}</option>
            <option value="DROP">{tt('House cable', 'ఇంటి కేబుల్')}</option>
          </Select>
          <Input label={tt('Real length (m)', 'అసలు పొడవు (మీ)')} type="number" min={0} value={form.lengthMeters} onChange={set('lengthMeters')} helperText={tt('Meter marks on the cable are better than the map.', 'మ్యాప్ కంటే కేబుల్‌పై ఉన్న మీటర్ మార్కులు సరైనవి.')} />
          <Input label={tt('Cores', 'కోర్లు')} type="number" min={1} value={form.totalCores} onChange={set('totalCores')} />
          <Input label={tt('Cores in use', 'వాడుతున్న కోర్లు')} type="number" min={0} value={form.liveCores} onChange={set('liveCores')} />
          <Select label={tt('Condition', 'స్థితి')} value={form.status} onChange={set('status')}>
            {CONDITIONS.filter(([v]) => !['fault', 'planned'].includes(v)).map(([v, en, te]) => <option key={v} value={v}>{tt(en, te)}</option>)}
          </Select>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>{tt('Cancel', 'వద్దు')}</Button>
          <Button type="submit" isLoading={busy}>{tt('Save', 'సేవ్')}</Button>
        </div>
      </form>
    </Modal>
  );
};

/** Puts a customer on a port of a box. Opened from a box (choose the customer) or from a router (choose the box). */
export const LinkCustomerForm: React.FC<{ boxId?: string; customer?: any; data: any; onClose: () => void; onSaved: (message: string) => void }> = ({ boxId, customer, data, onClose, onSaved }) => {
  const tt = useText();
  const { busy, problem, save } = useSave(onSaved);
  const [box, setBox] = useState(boxId || customer?.fatBoxId || '');
  const [person, setPerson] = useState<any>(customer || null);
  const [port, setPort] = useState(String(customer?.fatPortNumber || ''));
  const [drop, setDrop] = useState(String(customer?.dropCableLengthMeters || ''));
  // Only needed while the box is not known; a box already says its OLT and PON port
  const [olt, setOlt] = useState(ref(customer?.oltId));
  const [pon, setPon] = useState(ref(customer?.ponPortId));
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<any[] | null>(null);
  const [details, setDetails] = useState<any>(null);
  useEffect(() => {
    setDetails(null);
    if (box) api.getFiberNodeDetails(box).then((res: any) => res?.success && setDetails(res));
  }, [box]);
  const find = async () => {
    if (!search.trim()) return;
    const res: any = await api.get(`/operator/customers?search=${encodeURIComponent(search.trim())}`);
    setFound((res?.customers || []).slice(0, 20));
  };
  const free: number[] = [...new Set([...(details?.freePorts || []), ...(details?.customers || []).filter((c: any) => c.id === person?.id).map((c: any) => c.port)])].filter(Boolean).sort((a: number, b: number) => a - b) as number[];
  return (
    <Modal isOpen onClose={onClose} title={tt('Connect a customer to a box', 'కస్టమర్‌ను బాక్స్‌కు కలపండి')} maxWidth="lg">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(() => api.linkCustomerFiber({ customerId: person.id, fatBoxId: box || undefined, fatPortNumber: Number(port) || undefined, dropCableLengthMeters: Number(drop) || undefined, ...(box ? {} : { oltId: olt || undefined, ponPortId: pon || undefined }) })); }}>
        <Problem text={problem} />
        {person ? (
          <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm">
            <span className="font-medium text-slate-900">{person.name}</span>
            {!customer && <Button type="button" size="sm" variant="ghost" onClick={() => setPerson(null)}>{tt('Change', 'మార్చు')}</Button>}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-end gap-2">
              <Input label={tt('Customer name, phone or number', 'కస్టమర్ పేరు, ఫోన్ లేదా నంబర్')} value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); find(); } }} />
              <Button type="button" variant="secondary" onClick={find}>{tt('Find', 'వెతుకు')}</Button>
            </div>
            {found && !found.length && <p className="text-sm text-slate-500">{tt('No customer found.', 'కస్టమర్ దొరకలేదు.')}</p>}
            <div className="max-h-44 overflow-y-auto space-y-1">
              {(found || []).map((c) => (
                <button key={c._id} type="button" onClick={() => setPerson({ id: c._id, name: `${c.fullName} (${c.accountNumber})` })} className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 hover:bg-brand-50 text-sm">
                  {c.fullName} <span className="text-slate-500">{c.accountNumber} · {c.phone}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <Select label={tt('Box', 'బాక్స్')} value={box} onChange={(e) => { setBox(e.target.value); setPort(''); }}>
          <option value="">{tt('Not connected', 'కలపలేదు')}</option>
          {(data?.nodes || []).filter((n: any) => !['POLE', 'MANHOLE'].includes(n.type)).map((n: any) => <option key={n.id} value={n.id}>{n.code} — {n.name}</option>)}
        </Select>
        {!box && (
          <div className="grid grid-cols-2 gap-3">
            <Select label="OLT" value={olt} onChange={(e) => { setOlt(e.target.value); setPon(''); }}>
              <option value="">{tt('Not chosen', 'ఎంచుకోలేదు')}</option>
              {(data?.olts || []).map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </Select>
            <Select label={tt('PON port', 'PON పోర్టు')} value={pon} onChange={(e) => setPon(e.target.value)} disabled={!olt}>
              <option value="">{tt('Not chosen', 'ఎంచుకోలేదు')}</option>
              {(data?.pons || []).filter((p: any) => p.oltId === olt).map((p: any) => <option key={p.id} value={p.id}>{p.portIdentifier}</option>)}
            </Select>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Select label={tt('Port', 'పోర్టు')} value={port} onChange={(e) => setPort(e.target.value)} disabled={!box}>
            <option value="">{details && !free.length ? tt('No free port', 'ఖాళీ పోర్టు లేదు') : tt('Choose a free port', 'ఖాళీ పోర్టు ఎంచుకోండి')}</option>
            {free.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
          <Input label={tt('House cable length (m)', 'ఇంటి కేబుల్ పొడవు (మీ)')} type="number" min={0} value={drop} onChange={(e) => setDrop(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>{tt('Cancel', 'వద్దు')}</Button>
          <Button type="submit" isLoading={busy} disabled={!person}>{tt('Save', 'సేవ్')}</Button>
        </div>
      </form>
    </Modal>
  );
};

/** Which core of one cable is joined to which core of another inside a box. */
export const SpliceForm: React.FC<{ box: any; data: any; onClose: () => void; onSaved: (message: string) => void }> = ({ box, data, onClose, onSaved }) => {
  const tt = useText();
  const { busy, problem, save } = useSave(onSaved);
  const cables: any[] = (data?.segments || []).filter((s: any) => [ref(s.fromNodeId), ref(s.toNodeId)].includes(box.id));
  const [rows, setRows] = useState<any[]>((box.splices || []).map((s: any) => ({ ...s, fromCableId: String(s.fromCableId), toCableId: String(s.toCableId) })));
  const change = (i: number, key: string, value: any) => setRows((r) => r.map((row, k) => (k === i ? { ...row, [key]: value } : row)));
  const cores = (cableId: string) => Array.from({ length: cables.find((c) => c.id === cableId)?.totalCores || 0 }, (_, i) => i + 1);
  const cell = 'w-full px-2 py-1.5 text-sm bg-white border border-slate-300 rounded-lg';
  return (
    <Modal isOpen onClose={onClose} title={tt('Joined cores', 'కలిపిన కోర్లు')} subtitle={box.name} maxWidth="2xl">
      <div className="space-y-3">
        <Problem text={problem} />
        {cables.length < 2 ? <p className="text-sm text-slate-600">{tt('At least two cables must start or end at this box.', 'ఈ బాక్స్‌కు కనీసం రెండు కేబుళ్లు కలిసి ఉండాలి.')}</p> : (
          <div className="space-y-2 max-h-[50vh] overflow-y-auto">
            {rows.map((row, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto_1fr_1fr_auto] items-center gap-2">
                {(['from', 'to'] as const).map((side) => (
                  <React.Fragment key={side}>
                    {side === 'to' && <span className="text-slate-400">↔</span>}
                    <select aria-label={`${side} cable`} className={cell} value={row[`${side}CableId`]} onChange={(e) => change(i, `${side}CableId`, e.target.value)}>
                      {cables.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
                    </select>
                    <select aria-label={`${side} core`} className={cell} value={row[`${side}Core`]} onChange={(e) => change(i, `${side}Core`, Number(e.target.value))}>
                      {cores(row[`${side}CableId`]).map((n) => <option key={n} value={n}>{coreName(n)}</option>)}
                    </select>
                  </React.Fragment>
                ))}
                <Button size="sm" variant="ghost" onClick={() => setRows((r) => r.filter((_, k) => k !== i))}>✕</Button>
              </div>
            ))}
            <Button size="sm" variant="secondary" onClick={() => setRows((r) => [...r, { fromCableId: cables[0].id, fromCore: Math.min(r.length + 1, cables[0].totalCores), toCableId: cables[1].id, toCore: Math.min(r.length + 1, cables[1].totalCores) }])}>{tt('Add a joint', 'జాయింట్ చేర్చు')}</Button>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{tt('Close', 'మూసివేయి')}</Button>
          {cables.length >= 2 && <Button isLoading={busy} onClick={() => save(() => api.updateFiberNode(box.id, { splices: rows }))}>{tt('Save', 'సేవ్')}</Button>}
        </div>
      </div>
    </Modal>
  );
};

/** Turns the distance on an OTDR into a place on the map. */
export const FindCutForm: React.FC<{ data: any; onClose: () => void; onFound: (cut: any) => void }> = ({ data, onClose, onFound }) => {
  const tt = useText();
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [meters, setMeters] = useState('');
  const [result, setResult] = useState<any>(null);
  const { busy, problem, save } = useSave(() => undefined);
  const nodes = data?.nodes || [];
  return (
    <Modal isOpen onClose={onClose} title={tt('Find the cut with an OTDR reading', 'OTDR రీడింగ్‌తో కట్ కనుక్కోండి')} maxWidth="lg">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setResult(null); save(async () => { const res: any = await api.localizeFiberCut({ startNodeId: start, endNodeId: end || undefined, measuredDistanceMeters: Number(meters) }); if (res?.success) setResult(res.projection); return res; }); }}>
        <Problem text={problem} />
        <Select label={tt('Where was the OTDR connected?', 'OTDR ఎక్కడ పెట్టారు?')} value={start} onChange={(e) => setStart(e.target.value)} required>
          <option value="">{tt('Choose', 'ఎంచుకోండి')}</option>
          {(data?.olts || []).map((o: any) => <option key={o.id} value={o.id}>{o.name} (OLT)</option>)}
          {nodes.map((n: any) => <option key={n.id} value={n.id}>{n.code} — {n.name}</option>)}
        </Select>
        <Select label={tt('Which box does the line go to?', 'లైన్ ఏ బాక్స్‌కు వెళ్తుంది?')} value={end} onChange={(e) => setEnd(e.target.value)}>
          <option value="">{tt('Only one way to go', 'ఒకే దారి ఉంది')}</option>
          {nodes.map((n: any) => <option key={n.id} value={n.id}>{n.code} — {n.name}</option>)}
        </Select>
        <Input label={tt('Distance shown on the OTDR (m)', 'OTDR చూపిన దూరం (మీ)')} type="number" min={1} value={meters} onChange={(e) => setMeters(e.target.value)} required />
        {result && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-slate-800 space-y-1">
            <p className="font-semibold">{tt('The cut is on cable', 'కట్ ఉన్న కేబుల్')} {result.cable.code}, {result.between.from} → {result.between.to}</p>
            <p>{tt('Nearest box', 'దగ్గరి బాక్స్')}: {result.nearestAccessPoint.name}{result.nearestAccessPoint.distanceFromBreakMeters != null ? ` (${result.nearestAccessPoint.distanceFromBreakMeters} m)` : ''}</p>
            <p>{tt('Search within', 'ఇంత దూరంలో వెతకండి')}: ± {result.uncertaintyRadiusMeters} m</p>
            {result.notes.map((n: string) => <p key={n} className="text-slate-600">{n}</p>)}
            <Button type="button" size="sm" onClick={() => onFound(result)}>{tt('Show on the map', 'మ్యాప్‌లో చూపించు')}</Button>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>{tt('Close', 'మూసివేయి')}</Button>
          <Button type="submit" isLoading={busy}>{tt('Find', 'కనుక్కో')}</Button>
        </div>
      </form>
    </Modal>
  );
};

/** What is still missing on the map, so that tracing and alerts can work. */
export const MissingList: React.FC<{ stamp: any; onOpen: (type: string, id: string) => void }> = ({ stamp, onOpen }) => {
  const tt = useText();
  const [report, setReport] = useState<any>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    api.getFiberMapQuality().then((res: any) => (res?.success ? setReport(res.report) : setProblem(res?.error || 'Could not load')));
  }, [stamp]);
  const rows = useMemo(() => report?.validationErrors || [], [report]);
  if (problem) return <Problem text={problem} />;
  if (!report) return <p className="text-sm text-slate-500">{tt('Checking the map…', 'మ్యాప్ చెక్ చేస్తోంది…')}</p>;
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">{tt('What is missing on the map', 'మ్యాప్‌లో ఇంకా పెట్టాల్సినవి')}</h3>
        <p className="text-sm text-slate-600">{report.linkedCustomers}/{report.totalCustomers} {tt('customers connected', 'కస్టమర్లు కలిశారు')} · {report.dataQualityScore}% {tt('complete', 'పూర్తి')}</p>
      </div>
      {!rows.length && <p className="text-sm text-emerald-700">{tt('Nothing is missing.', 'అన్నీ సరిగ్గా ఉన్నాయి.')}</p>}
      <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
        {rows.slice(0, 200).map((r: any, i: number) => (
          <div key={i} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="flex items-center gap-2 text-slate-800"><span className={`w-2 h-2 rounded-full shrink-0 ${r.severity === 'CRITICAL' ? 'bg-rose-500' : 'bg-amber-500'}`} />{r.description}</span>
            <Button size="sm" variant="secondary" onClick={() => onOpen(r.resourceType, r.resourceId)}>{tt('Fix', 'సరిచేయి')}</Button>
          </div>
        ))}
        {rows.length > 200 && <p className="py-2 text-sm text-slate-500">+ {rows.length - 200}</p>}
      </div>
    </div>
  );
};

/** Ports of a box, how it is fed and who hangs on it. */
export const BoxInside: React.FC<{ boxId: string; stamp: any; onLink: () => void }> = ({ boxId, stamp, onLink }) => {
  const tt = useText();
  const [d, setD] = useState<any>(null);
  useEffect(() => {
    let live = true;
    api.getFiberNodeDetails(boxId).then((res: any) => live && res?.success && setD(res));
    return () => { live = false; };
  }, [boxId, stamp]);
  if (!d) return null;
  return (
    <div className="space-y-2 text-xs text-slate-700">
      <p>{d.connected ? `${tt('Fed by', 'ఫైబర్ వచ్చే దారి')}: ${d.path.join(' ← ')}` : <span className="text-rose-700 font-semibold">{tt('No way up to an OLT. Edit the box and choose where the fibre comes from.', 'OLT వరకు దారి లేదు. బాక్స్ మార్చి, ఫైబర్ ఎక్కడి నుంచి వస్తుందో ఎంచుకోండి.')}</span>}</p>
      <p>{d.splitterRatio ? `1:${d.splitterRatio} · ` : ''}{d.freePorts.length} {tt('free ports', 'ఖాళీ పోర్టులు')}</p>
      <div className="max-h-40 overflow-y-auto space-y-1">
        {d.boxes.map((b: any) => <p key={b.id} className="px-2 py-1 rounded-lg bg-slate-50 border border-slate-200">{b.port ? `${b.port}. ` : ''}{b.name}</p>)}
        {d.customers.map((c: any) => (
          <p key={c.id} className="flex items-center gap-2 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200">
            <span className={`w-2 h-2 rounded-full ${c.online ? 'bg-emerald-500' : c.online === false ? 'bg-rose-500' : 'bg-slate-400'}`} />
            <span className="truncate">{c.port ? `${c.port}. ` : ''}{c.name}</span>
            <span className="ml-auto text-slate-500">{c.rxPowerDbm != null ? `${c.rxPowerDbm} dBm` : ''}</span>
          </p>
        ))}
      </div>
      <Button size="sm" variant="secondary" className="w-full" onClick={onLink}>{tt('Connect a customer', 'కస్టమర్‌ను కలపండి')}</Button>
    </div>
  );
};
