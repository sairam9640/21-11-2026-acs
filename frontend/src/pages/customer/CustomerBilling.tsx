import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  CheckCircle2,
  Calendar,
  Download,
  AlertCircle,
  Clock,
  Shield,
  Zap,
  ArrowRight,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Card } from '../../components/ui/Card.js';
import { Button, Input } from '../../components/ui/Button.js';
import { Badge } from '../../components/ui/Badge.js';
import { Modal } from '../../components/ui/Modal.js';
import { toast } from '../../components/ui/Feedback.js';
import { api } from '../../services/api.js';

const loadRazorpay = () =>
  new Promise<void>((resolve, reject) => {
    if ((window as any).Razorpay) return resolve();
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not open the payment window. Check your internet connection.'));
    document.body.appendChild(script);
  });

export const CustomerBilling: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [gateways, setGateways] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Pay Modal
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [selectedGateway, setSelectedGateway] = useState('');
  const [isProcessingPay, setIsProcessingPay] = useState(false);
  const [activeTxn, setActiveTxn] = useState<any>(null);
  const [reference, setReference] = useState('');

  const fetchBillingData = async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const [homeRes, invRes, gwRes]: any = await Promise.all([
        api.getCustomerHome(),
        api.getCustomerInvoices(),
        api.getCustomerPaymentGateways(),
      ]);

      if (!silent) setIsLoading(false);
      if (homeRes.success) setData(homeRes);
      if (invRes.success) setInvoices(invRes.invoices || []);
      if (gwRes.success) {
        setGateways(gwRes.gateways || []);
        setSelectedGateway(gwRes.gateways?.[0]?.gateway || '');
      }
    } catch (err: any) {
      if (!silent) {
        setIsLoading(false);
        setError(err.message || 'Failed to fetch billing info');
      }
    }
  };

  useEffect(() => {
    fetchBillingData();
  }, []);

  const closePay = () => {
    setIsPayModalOpen(false);
    setActiveTxn(null);
    setReference('');
  };

  const openRazorpay = async (order: any) => {
    await loadRazorpay();
    new (window as any).Razorpay({
      key: order.gatewayData?.razorpayKey,
      order_id: order.orderId,
      amount: Math.round(order.amount * 100),
      currency: 'INR',
      name: data?.customer?.ispName || 'Broadband bill',
      description: plan?.name,
      prefill: { name: data?.customer?.fullName, contact: data?.customer?.phone, email: data?.customer?.email },
      handler: () => {
        toast.success('Payment received. Your plan updates as soon as the bank confirms it, usually within a minute.');
        window.setTimeout(() => fetchBillingData(true), 5000);
      },
    }).open();
  };

  const handleInitiatePayment = async () => {
    setIsProcessingPay(true);
    try {
      const res: any = await api.initiateCustomerPayment({ gateway: selectedGateway });
      if (!res.success) throw new Error(res.error || 'Could not start the payment.');
      if (res.gateway === 'UPI_DIRECT') {
        setActiveTxn(res);
      } else {
        closePay();
        await openRazorpay(res);
      }
    } catch (err: any) {
      toast.error(err.message || 'Could not start the payment.');
    } finally {
      setIsProcessingPay(false);
    }
  };

  const handleSubmitReference = async () => {
    setIsProcessingPay(true);
    const res: any = await api.submitPaymentReference({
      transactionId: activeTxn.transactionId,
      reference: reference.trim(),
    });
    setIsProcessingPay(false);
    if (!res.success) {
      toast.error(res.error || 'Could not save the reference number.');
      return;
    }
    toast.success(res.message);
    closePay();
    fetchBillingData(true);
  };

  const plan = data?.customer?.plan;
  const payable = Number(plan?.monthlyFee || plan?.price || 0);

  return (
    <Shell
      portalType="customer"
      title="Billing"
      breadcrumbs={[{ label: 'Home', href: '/customer' }, { label: 'Billing & Invoices' }]}
    >
      <StateWrapper isLoading={isLoading && !data} hasData={Boolean(data)} error={error} onRetry={() => fetchBillingData(false)}>
        <div className="space-y-6 max-w-5xl mx-auto pb-12">
          {/* Active Plan Card */}
          <Card className="p-6 text-white rounded-xl shadow-card space-y-4 bg-slate-900">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <span className="text-xs font-semibold text-brand-400">Your plan</span>
                <h2 className="text-2xl font-semibold mt-1">{plan?.name || 'No plan assigned'}</h2>
                <p className="text-xs text-slate-300 font-mono mt-0.5">Account #: {data?.customer?.accountNumber}</p>
              </div>

              <div className="flex items-center space-x-3">
                <div className="text-right">
                  <span className="text-3xl font-semibold tabular-nums text-emerald-400">₹{payable}</span>
                  <span className="text-xs text-slate-400 block">/month</span>
                </div>
                <Button
                  onClick={() => setIsPayModalOpen(true)}
                  disabled={!payable}
                >
                  Pay Online
                </Button>
              </div>
            </div>
          </Card>

          {/* Invoices Ledger */}
          <Card className="overflow-hidden border border-slate-200 bg-white rounded-xl shadow-xs">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-semibold text-slate-900 text-sm">Invoices and receipts</h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase">
                    <th className="py-3 px-4">Invoice #</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Payment Mode</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4 text-right">Download Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-sans">
                  {invoices.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400 italic">
                        No past invoices available.
                      </td>
                    </tr>
                  ) : (
                    invoices.map((inv: any) => {
                      const isPaid = /paid|success|settled/i.test(String(inv.status || ''));
                      return (
                        <tr key={inv.invoiceId || inv.transactionId} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono font-semibold text-slate-900">{inv.invoiceId}</td>
                          <td className="py-3 px-4 font-semibold text-slate-800">{inv.planName}</td>
                          <td className="py-3 px-4 font-mono font-semibold text-emerald-700">₹{inv.amount}</td>
                          <td className="py-3 px-4 text-slate-600 font-mono">{inv.paymentMode}</td>
                          <td className="py-3 px-4">
                            <Badge variant={isPaid ? 'success' : 'warning'}>{inv.status || 'Unknown'}</Badge>
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-500 text-xs">
                            {new Date(inv.date).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await api.openInvoiceReceipt(
                                    inv.receiptUrl || `/api/v1/customer/invoices/${inv.rawInvoiceId || inv.transactionId || inv.invoiceId}/download`,
                                    inv.invoiceId
                                  );
                                } catch (err: any) {
                                  toast.error(err?.message || 'Unable to download invoice');
                                }
                              }}
                              className="inline-flex items-center text-xs font-semibold text-brand-700 hover:underline cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5 mr-1" />
                              Print / Download
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </StateWrapper>

      <Modal
        isOpen={isPayModalOpen}
        onClose={closePay}
        title={activeTxn ? 'Pay with UPI' : 'Pay your bill'}
        subtitle={`₹${activeTxn?.amount ?? payable} for ${plan?.name || 'your plan'}`}
      >
        {!activeTxn ? (
          <div className="space-y-4">
            {gateways.length === 0 ? (
              <p className="text-sm text-slate-600">
                Your ISP has not turned on online payment yet. Please contact them to pay your bill.
              </p>
            ) : (
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-medium text-slate-700">How do you want to pay?</legend>
                {gateways.map((gw: any) => (
                  <label
                    key={gw.gateway}
                    className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm font-medium text-slate-900 ${
                      selectedGateway === gw.gateway ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="gateway"
                      checked={selectedGateway === gw.gateway}
                      onChange={() => setSelectedGateway(gw.gateway)}
                    />
                    {gw.displayName}
                  </label>
                ))}
              </fieldset>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={closePay}>Cancel</Button>
              <Button onClick={handleInitiatePayment} isLoading={isProcessingPay} disabled={!selectedGateway || !payable}>
                Pay ₹{payable}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-col items-center gap-3 rounded-lg border border-slate-200 p-4 text-center">
              <img src={activeTxn.qrCodeDataUrl} alt="UPI payment QR code" className="h-48 w-48" />
              <p className="text-sm text-slate-600">
                Scan with any UPI app, or pay to <strong className="select-all text-slate-900">{activeTxn.upiId}</strong>
              </p>
              <a href={activeTxn.upiLink} className="text-sm font-medium text-brand-600 hover:text-brand-700 sm:hidden">
                Open UPI app
              </a>
            </div>
            <Input
              label="UPI reference (UTR) number"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="12-digit number from your UPI app"
              helperText="Your plan renews after your ISP matches this number with the payment."
            />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={closePay}>Close</Button>
              <Button onClick={handleSubmitReference} isLoading={isProcessingPay} disabled={reference.trim().length < 8}>
                I have paid
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </Shell>
  );
};
