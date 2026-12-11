import React, { useEffect, useMemo, useRef, useState } from 'react';
import { goOnline, onValue, ref, set } from 'firebase/database';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle, CheckCircle2, Receipt, ShieldCheck, Smartphone, Wifi, Zap } from 'lucide-react';
import { db } from '../firebase';
import { QrDisplayState, RestaurantInfo } from '../types';

const QrDisplayPage: React.FC = () => {
  const [qrState, setQrState] = useState<QrDisplayState | null>(null);
  const [restaurantInfo, setRestaurantInfo] = useState<RestaurantInfo>({
    name: 'DRONA POS',
    phone: '',
    address: '',
  });
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const [billAnimating, setBillAnimating] = useState<{ amount: number; tableName?: string } | null>(null);
  const prevQrRef = useRef<QrDisplayState | null>(null);

  // Keep mobile screen always on using Screen Wake Lock API
  useEffect(() => {
    let wakeLock: WakeLockSentinel | null = null;

    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator) {
          wakeLock = await navigator.wakeLock.request('screen');
          setWakeLockActive(true);
          wakeLock.addEventListener('release', () => {
            setWakeLockActive(false);
          });
        }
      } catch {
        setWakeLockActive(false);
      }
    };

    requestWakeLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
        goOnline(db);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (wakeLock) {
        wakeLock.release().catch(() => {});
      }
    };
  }, []);

  // Subscribe to Firebase realtime updates
  useEffect(() => {
    const unsubQr = onValue(ref(db, 'users/public/settings/qrDisplay'), (snap) => {
      const next = snap.val() as QrDisplayState | null;
      const prev = prevQrRef.current;
      if (prev?.active && prev.amount > 0 && next && !next.active) {
        setBillAnimating({ amount: prev.amount, tableName: prev.tableName });
        setTimeout(() => setBillAnimating(null), 2800);
      }
      prevQrRef.current = next;
      setQrState(next);
    });

    const unsubSettings = onValue(ref(db, 'users/public/settings'), (snap) => {
      const data = snap.val();
      if (data?.restaurantInfo) {
        setRestaurantInfo(data.restaurantInfo);
      }
    });

    return () => {
      unsubQr();
      unsubSettings();
    };
  }, []);

  const activeUpiId = (qrState?.upiId || restaurantInfo.upiId || '').trim();
  const displayBrandName = 'DRONA POS';

  const upiUri = useMemo(() => {
    if (!qrState?.active || !qrState.amount || !activeUpiId) return '';
    return `upi://pay?pa=${encodeURIComponent(activeUpiId)}&pn=${encodeURIComponent(displayBrandName)}&am=${qrState.amount.toFixed(2)}&cu=INR`;
  }, [qrState, activeUpiId]);

  const handleClearQr = () => {
    set(ref(db, 'users/public/settings/qrDisplay'), {
      active: false,
      amount: 0,
      upiId: activeUpiId,
      restaurantName: displayBrandName,
      updatedAt: Date.now(),
    }).catch(() => {});
  };

  // Active Payment QR Mode (Pine Labs Terminal Style)
  if (qrState?.active && qrState.amount > 0 && upiUri) {
    return (
      <div className="min-h-screen bg-[#0b101b] text-white flex flex-col justify-between p-5 select-none">
        {/* Terminal Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <img src="/dronaiconn.ico" alt="Drona POS" className="w-10 h-10 rounded-xl bg-white/10 p-1 object-contain" />
            <div>
              <p className="text-[10px] uppercase tracking-[0.22em] text-emerald-400 font-black">DRONA POS TERMINAL</p>
              <h1 className="text-base font-black text-white">UPI Payment Gateway</h1>
            </div>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold">
            <Wifi size={14} />
            <span>{wakeLockActive ? 'Always On' : 'Live'}</span>
          </div>
        </div>

        {/* Center Payment Card */}
        <div className="my-auto py-4 flex flex-col items-center">
          <div className="w-full max-w-xs rounded-3xl bg-[#131b2e] border border-white/10 p-6 shadow-2xl flex flex-col items-center">
            {qrState.tableName && (
              <span className="mb-3 px-3.5 py-1 rounded-full bg-blue-500/15 border border-blue-400/30 text-blue-300 text-xs font-bold">
                {qrState.tableName}
              </span>
            )}

            <p className="text-xs uppercase tracking-widest text-slate-400 font-bold">Amount Payable</p>
            <p className="text-4xl font-black text-white mt-1 mb-5">₹{qrState.amount.toFixed(2)}</p>

            <div className="bg-white p-4 rounded-2xl shadow-lg">
              <QRCodeSVG value={upiUri} size={220} level="H" includeMargin={false} />
            </div>

            <p className="text-[11px] text-slate-400 mt-4 font-mono">{activeUpiId}</p>
            <div className="mt-3 flex items-center gap-1.5 text-[11px] text-emerald-400 font-semibold">
              <ShieldCheck size={14} />
              <span>Scan with any UPI App</span>
            </div>
          </div>
        </div>

        <button
          onClick={handleClearQr}
          className="w-full max-w-xs mx-auto py-3.5 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all"
        >
          <CheckCircle size={18} className="text-emerald-400" />
          <span>Cancel / Back to Terminal</span>
        </button>
      </div>
    );
  }

  // Standby Mode: Pine Labs Style Payment Terminal + Upward Bill Animation
  return (
    <div className="relative h-screen bg-[#0b101b] text-white flex flex-col justify-between overflow-hidden select-none p-5">
      {/* Upward Thermal Receipt Animation Overlay on Checkout */}
      {billAnimating && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm pointer-events-none">
          <div className="w-72 bg-[#fffdf7] text-slate-900 shadow-2xl animate-[billUp_2.8s_cubic-bezier(0.22,1,0.36,1)_forwards] relative">
            {/* Serrated top edge */}
            <div
              className="h-3 w-full"
              style={{
                background: 'radial-gradient(circle at 8px 0, transparent 6px, #fffdf7 6.5px)',
                backgroundSize: '16px 12px',
              }}
            />
            <div className="px-6 py-4 font-mono text-xs">
              <div className="text-center border-b border-dashed border-slate-300 pb-3">
                <p className="text-sm font-black tracking-widest text-slate-900">DRONA POS</p>
                <p className="text-[10px] text-slate-500 mt-0.5">DIGITAL PAYMENT RECEIPT</p>
              </div>

              <div className="py-3 space-y-1.5 border-b border-dashed border-slate-300">
                <div className="flex justify-between">
                  <span className="text-slate-500">DATE</span>
                  <span className="font-bold">{new Date().toLocaleDateString()}</span>
                </div>
                {billAnimating.tableName && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">TABLE</span>
                    <span className="font-bold">{billAnimating.tableName}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">MODE</span>
                  <span className="font-bold text-emerald-700">UPI • PAID</span>
                </div>
              </div>

              <div className="py-3 flex items-center justify-between border-b border-dashed border-slate-300">
                <span className="text-xs font-black">TOTAL PAID</span>
                <span className="text-xl font-black text-slate-900">₹{billAnimating.amount.toFixed(2)}</span>
              </div>

              <div className="pt-3 flex flex-col items-center text-center">
                <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mb-1.5">
                  <CheckCircle2 size={20} />
                </div>
                <p className="text-[11px] font-black text-emerald-700 uppercase tracking-wider">Payment Successful</p>
                <p className="text-[10px] text-slate-400 mt-0.5">Thank you for visiting!</p>
              </div>
            </div>
            {/* Serrated bottom edge */}
            <div
              className="h-3 w-full"
              style={{
                background: 'radial-gradient(circle at 8px 12px, transparent 6px, #fffdf7 6.5px)',
                backgroundSize: '16px 12px',
              }}
            />
          </div>
        </div>
      )}

      <style>{`
        @keyframes billUp {
          0% { transform: translateY(60px) scale(0.95); opacity: 0; }
          15% { transform: translateY(0) scale(1); opacity: 1; }
          55% { transform: translateY(0) scale(1); opacity: 1; }
          100% { transform: translateY(-120vh) scale(0.95); opacity: 0; }
        }
      `}</style>

      {/* Terminal Header */}
      <header className="flex items-center justify-between border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <img
            src="/dronaiconn.ico"
            alt="Drona POS"
            className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 p-1 object-contain"
          />
          <div>
            <h1 className="text-base font-black tracking-tight text-white leading-none">DRONA POS</h1>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-400 mt-1">
              Payment Terminal
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold">
          <Zap size={12} className="fill-emerald-400 text-emerald-400" />
          <span>{wakeLockActive ? 'Always On' : 'Online'}</span>
        </div>
      </header>

      {/* Center Terminal Card */}
      <main className="my-auto flex flex-col items-center w-full max-w-xs mx-auto">
        <div className="w-full rounded-3xl bg-[#131b2e] border border-white/10 p-7 shadow-2xl flex flex-col items-center text-center">
          <div className="w-16 h-16 rounded-2xl bg-blue-500/15 border border-blue-400/30 text-blue-400 flex items-center justify-center mb-5">
            <Smartphone size={32} />
          </div>
          <h2 className="text-xl font-black text-white">Terminal Ready</h2>
          <p className="text-xs text-slate-400 mt-2 leading-relaxed">
            Select <strong className="text-white">UPI</strong> on the POS billing screen to generate the payment QR here.
          </p>

          <div className="mt-6 pt-4 border-t border-white/10 w-full flex items-center justify-center gap-2 text-[11px] font-bold text-slate-400">
            <ShieldCheck size={14} className="text-emerald-400" />
            <span>GPay • PhonePe • Paytm • BHIM</span>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="text-center text-[11px] text-slate-500 font-semibold">
        Secured by <strong className="text-slate-300">DRONA POS</strong>
      </footer>
    </div>
  );
};

export default QrDisplayPage;
