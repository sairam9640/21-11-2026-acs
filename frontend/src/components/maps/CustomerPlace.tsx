import React, { useState } from 'react';
import { Link2, MapPin, Navigation } from 'lucide-react';
import { api } from '../../services/api.js';
import { Button, Input } from '../ui/Button.js';
import { Modal } from '../ui/Modal.js';
import { toast } from '../ui/Feedback.js';
import { LinkCustomerForm, useText } from './FiberPanels.js';
import { PlacePicker } from './PlacePicker.js';

/** Where the house is and which box, PON port and OLT it hangs on. The fibre map shows the same data. */
export const CustomerPlace: React.FC<{ customer: any; device?: any; route: any[]; onSaved: () => void }> = ({ customer, device, route, onSaved }) => {
  const tt = useText();
  const at = [customer?.address?.coordinates, device?.gpsLocation].find((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng) && (p.lat || p.lng)) || null;
  const [picking, setPicking] = useState(false);
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [network, setNetwork] = useState<any>(null);
  const drop = customer?.fiberDropInfo || {};
  const linked = route.filter((n) => n.isConfigured && n.nodeType !== 'ONT_DEVICE');

  const save = async () => {
    setBusy(true);
    setProblem('');
    const res: any = await api.put(`/operator/customers/${customer._id}/place`, text.trim() ? { text: text.trim() } : point);
    setBusy(false);
    if (!res.success) return setProblem(res.error);
    setPicking(false);
    toast.success(tt('Location saved. The fibre map shows it too.', 'లొకేషన్ సేవ్ అయింది. ఫైబర్ మ్యాప్‌లో కూడా వస్తుంది.'));
    onSaved();
  };
  const openLink = async () => {
    setBusy(true);
    const res: any = await api.getGisAutoTopology(false);
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    setNetwork(res);
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-semibold text-slate-900">{tt('House location', 'ఇంటి లొకేషన్')}</h3>
        <p className="mt-1 text-sm text-slate-600">{at ? `${Number(at.lat).toFixed(6)}, ${Number(at.lng).toFixed(6)}` : tt('Not added yet.', 'ఇంకా పెట్టలేదు.')}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" variant={at ? 'secondary' : 'primary'} icon={MapPin} onClick={() => { setPoint(at); setText(''); setProblem(''); setPicking(true); }}>{at ? tt('Change', 'మార్చు') : tt('Add location', 'లొకేషన్ పెట్టు')}</Button>
          {at && <a className="inline-flex items-center rounded-lg px-3 py-[7px] text-xs font-medium text-brand-700 hover:bg-brand-50" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${at.lat},${at.lng}`}><Navigation className="mr-2 h-4 w-4" />{tt('Directions', 'దారి చూపు')}</a>}
        </div>
      </section>
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-semibold text-slate-900">{tt('OLT and box', 'OLT, బాక్స్')}</h3>
        <p className="mt-1 text-sm text-slate-600">{linked.length ? linked.map((n) => n.name).join(' → ') : tt('Not linked yet.', 'ఇంకా కలపలేదు.')}{drop.fatPortNumber ? ` · ${tt('port', 'పోర్ట్')} ${drop.fatPortNumber}` : ''}</p>
        <Button className="mt-4" size="sm" variant={linked.length ? 'secondary' : 'primary'} icon={Link2} isLoading={busy && !picking} onClick={openLink}>{linked.length ? tt('Change', 'మార్చు') : tt('Choose OLT and box', 'OLT, బాక్స్ ఎంచుకో')}</Button>
      </section>
      <Modal isOpen={picking} onClose={() => setPicking(false)} title={tt('House location', 'ఇంటి లొకేషన్')} maxWidth="lg">
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <Input label={tt('Google Maps link or numbers', 'Google Maps లింక్ లేదా నంబర్లు')} placeholder="https://maps.app.goo.gl/… · 17.3850, 78.4867" value={text} onChange={(e) => setText(e.target.value)} helperText={tt('Or tap the house on the map.', 'లేదా మ్యాప్‌లో ఇంటిపై నొక్కండి.')} />
          <PlacePicker value={point} near={at} onPick={(p) => { setPoint(p); setText(''); }} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => navigator.geolocation
              ? navigator.geolocation.getCurrentPosition((p) => { setPoint({ lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)) }); setText(''); }, () => setProblem(tt('This phone or computer did not give its place.', 'ఈ ఫోన్/కంప్యూటర్ లొకేషన్ ఇవ్వలేదు.')), { enableHighAccuracy: true, timeout: 8000 })
              : setProblem(tt('This phone or computer did not give its place.', 'ఈ ఫోన్/కంప్యూటర్ లొకేషన్ ఇవ్వలేదు.'))}>{tt('I am at the house now', 'నేను ఇప్పుడు ఆ ఇంట్లోనే ఉన్నాను')}</Button>
            {point && !text && <span className="text-xs tabular-nums text-slate-500">{point.lat.toFixed(6)}, {point.lng.toFixed(6)}</span>}
          </div>
          {problem && <p role="alert" className="text-sm text-rose-700">{problem}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setPicking(false)}>{tt('Cancel', 'వద్దు')}</Button><Button type="submit" isLoading={busy} disabled={!point && !text.trim()}>{tt('Save', 'సేవ్')}</Button></div>
        </form>
      </Modal>
      {network && (
        <LinkCustomerForm
          data={network}
          customer={{ id: customer._id, name: customer.fullName, fatBoxId: drop.fatBoxId ? String(drop.fatBoxId) : '', fatPortNumber: drop.fatPortNumber, dropCableLengthMeters: drop.dropCableLengthMeters, oltId: drop.oltId || device?.oltId, ponPortId: drop.ponPortId || device?.ponPortId }}
          onClose={() => setNetwork(null)}
          onSaved={(message) => { setNetwork(null); toast.success(message); onSaved(); }}
        />
      )}
    </div>
  );
};
