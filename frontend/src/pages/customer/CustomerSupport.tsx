import React, { useEffect, useState } from 'react';
import { HelpCircle, Bot, Send, Ticket, Plus, CheckCircle2 } from 'lucide-react';
import { MobileShell } from '../../components/layout/MobileShell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button, Input } from '../../components/ui/Button.js';
import { dateTime, TICKET_KINDS, ticketState, ticketTone } from '../../utils/names.js';
import { toast } from '../../components/ui/Feedback.js';
import { api } from '../../services/api.js';

export const CustomerSupport: React.FC = () => {
  const [tickets, setTickets] = useState<any[]>([]);
  const [chatMessage, setChatMessage] = useState('');
  const [chatHistory, setChatHistory] = useState<any[]>([
    {
      sender: 'ai',
      text: 'Hello! Tell me what is wrong with your internet, or ask about Wi-Fi and bills.',
    },
  ]);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [kind, setKind] = useState('NO_INTERNET');
  const [text, setText] = useState('');
  const [isSending, setIsSending] = useState(false);

  const sendComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    const name = TICKET_KINDS.find(([id]) => id === kind)?.[1] || 'Help';
    const res = await api.createCustomerTicket({ subject: name, description: text.trim(), category: kind });
    setIsSending(false);
    if (!res.success) return toast.error(res.error || 'Your complaint was not sent');
    toast.success('We got your complaint.');
    setText('');
    fetchTickets();
  };

  const fetchTickets = async () => {
    const res = await api.getCustomerTickets();
    if (res.success) setTickets(res.tickets || []);
  };

  useEffect(() => {
    fetchTickets();
  }, []);

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatMessage.trim()) return;

    const userMsg = chatMessage;
    setChatHistory((prev) => [...prev, { sender: 'user', text: userMsg }]);
    setChatMessage('');
    setIsChatLoading(true);

    const res = await api.customerAiChat(userMsg);
    setIsChatLoading(false);

    if (res.success) {
      setChatHistory((prev) => [
        ...prev,
        { sender: 'ai', text: res.reply, action: res.suggestedAction },
      ]);
    } else {
      setChatMessage(userMsg);
      toast.error(res.error || 'Your message was not sent');
    }
  };

  return (
    <MobileShell portalType="customer" title="Help">
      <div className="space-y-4">
        {/* Interactive AI Chatbot Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-card">
          <div className="flex items-center space-x-2 border-b border-slate-200 pb-2">
            <Bot className="w-5 h-5 text-brand-600" />
            <h3 className="text-xs font-semibold text-slate-900">Quick help</h3>
          </div>

          <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
            {chatHistory.map((msg, i) => (
              <div
                key={i}
                className={`p-3 rounded-xl text-xs max-w-[85%] ${
                  msg.sender === 'user'
                    ? 'ml-auto bg-brand-600 text-white rounded-br-none'
                    : 'bg-slate-100 text-slate-800 rounded-bl-none'
                }`}
              >
                <p>{msg.text}</p>
              </div>
            ))}
          </div>

          <form onSubmit={handleSendChat} className="flex gap-2 pt-2 border-t border-slate-200">
            <input
              type="text"
              placeholder="Ask a question or report an issue..."
              value={chatMessage}
              onChange={(e) => setChatMessage(e.target.value)}
              className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            <Button size="sm" type="submit" variant="primary" isLoading={isChatLoading}>
              <Send className="w-3.5 h-3.5" />
            </Button>
          </form>
        </div>

        <form onSubmit={sendComplaint} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-900">Send a complaint</h3>
          <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="What is wrong" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            {TICKET_KINDS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={2000} required minLength={5} placeholder="Tell us what happened" aria-label="Tell us what happened" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <Button type="submit" className="w-full" isLoading={isSending}>Send</Button>
        </form>

        {/* Existing Tickets Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-card">
          <div className="flex justify-between items-center border-b border-slate-200 pb-2">
            <h3 className="text-xs font-semibold text-slate-900 flex items-center space-x-2">
              <Ticket className="w-4 h-4 text-emerald-700" />
              <span>Your complaints</span>
            </h3>
          </div>

          <div className="space-y-2">
            {tickets.length === 0 ? (
              <p className="text-xs text-slate-400 py-3 text-center">You have not sent any.</p>
            ) : (
              tickets.map((t) => (
                <div key={t._id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                  <div className="flex justify-between items-start">
                    <p className="text-xs font-semibold text-slate-800">{t.subject}</p>
                    <Badge variant={ticketTone(t.status)} dot>{ticketState(t.status)}</Badge>
                  </div>
                  {t.description && <p className="text-sm text-slate-700">{t.description}</p>}
                  <p className="text-xs text-slate-500">{t.ticketNumber}, {dateTime(t.createdAt)}</p>
                  {(t.comments || []).map((c: any, i: number) => (
                    <p key={i} className="rounded-lg bg-white px-3 py-2 text-sm text-slate-800">{c.message}<span className="block text-2xs text-slate-500">{dateTime(c.createdAt)}</span></p>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </MobileShell>
  );
};
