'use client';

import React, { useState, useRef, useEffect } from 'react';
import { ClipboardCheck, Truck, MapPin, CheckCircle2, AlertCircle, Trash2, Camera, ArrowRight, RotateCcw } from 'lucide-react';
import { TRAM } from '@/lib/constants';
import { processOrders, updateCartPosition } from '@/lib/trackingActions';
import { addToOfflineQueue } from '@/lib/offlineQueue';

interface InventoryMenuProps {
  initialMsnv?: string;
  isOnline: boolean;
  onUpdateQueueCount: () => void;
}

type StationKey = 'T1' | 'T2' | 'T3' | 'T4' | 'T5' | 'T6';
type T3T4Mode = 'ORDER_TO_CART' | 'CART_TO_LOC' | 'ORDER_TO_LOC';
type CameraTarget = 'ORDER' | 'CART_FOR_ORDER' | 'CART_FOR_LOC' | 'LOC_FOR_ORDER' | 'LOC_FOR_CART';

const INVENTORY_STATIONS: { key: StationKey; label: string; value: string; hasCartFlow: boolean }[] = [
  { key: 'T1', label: 'T1 - Khu vực Dán', value: TRAM.T1, hasCartFlow: false },
  { key: 'T2', label: 'T2 - Khu vực Cắt', value: TRAM.T2, hasCartFlow: false },
  { key: 'T3', label: 'T3 - Thành hình', value: TRAM.T3, hasCartFlow: true },
  { key: 'T4', label: 'T4 - Hàng khuôn', value: TRAM.T4, hasCartFlow: true },
  { key: 'T5', label: 'T5 - Hàng Die-cut', value: TRAM.T5, hasCartFlow: false },
  { key: 'T6', label: 'T6 - Kho tạm', value: TRAM.T6, hasCartFlow: false },
];

function normalizeOrderOrCart(raw: string): string {
  const code = raw.trim().toUpperCase();
  if (!code) return '';
  if (/^XE\s*-?\s*\d+$/.test(code)) {
    const num = code.match(/\d+/)?.[0];
    return num ? `Xe-${num}` : code;
  }
  if (/^RPRO-\d{6}-\d{4}$/.test(code)) return code;
  if (/^\d{10}$/.test(code)) return `RPRO-${code.slice(0, 6)}-${code.slice(6)}`;
  if (/^\d{6}-\d{4}$/.test(code)) return `RPRO-${code}`;
  if (/^RPRO\d{10}$/.test(code)) return `RPRO-${code.slice(4, 10)}-${code.slice(10)}`;
  if (/^RPR-\d{6}-\d{4}$/.test(code)) return `RPRO-${code.slice(4)}`;
  return code;
}

function extractOrderCodes(raw: string): string[] {
  const upper = raw.toUpperCase();
  const rproMatches = upper.match(/RPRO-\d{6}-\d{4}/g);
  if (rproMatches && rproMatches.length > 0) {
    return Array.from(new Set(rproMatches));
  }
  const parts = upper
    .split(/[\s,;|]+/)
    .map(normalizeOrderOrCart)
    .filter(p => /^RPRO-\d{6}-\d{4}$/.test(p));
  return Array.from(new Set(parts));
}

export default function InventoryMenu({ initialMsnv = '', isOnline, onUpdateQueueCount }: InventoryMenuProps) {
  const [isSetupDone, setIsSetupDone] = useState(false);
  const [msnv, setMsnv] = useState(initialMsnv);
  const [selectedKey, setSelectedKey] = useState<StationKey>('T1');
  const [t3t4Mode, setT3t4Mode] = useState<T3T4Mode>('ORDER_TO_CART');

  // State cho Scan đơn vào vị trí (T1, T2, T5, T6) hoặc Scan đơn lên xe (T3, T4)
  const [orderInput, setOrderInput] = useState('');
  const [scannedOrders, setScannedOrders] = useState<string[]>([]);
  const [targetInput, setTargetInput] = useState(''); // Vị trí (gõ tùy thích) hoặc Mã Xe (chỉ quét QR)

  // State riêng cho Scan xe vào vị trí (T3, T4 - Tab 2)
  const [cartCode, setCartCode] = useState(''); // Chỉ quét QR
  const [cartLocation, setCartLocation] = useState(''); // Gõ tùy thích

  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Camera state (dùng Html5Qrcode có sẵn)
  const [activeCameraTarget, setActiveCameraTarget] = useState<CameraTarget | null>(null);
  const html5QrCodeRef = useRef<any>(null);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });

  const currentStation = INVENTORY_STATIONS.find(s => s.key === selectedKey)!;

  const stopCamera = async () => {
    if (html5QrCodeRef.current) {
      try {
        await html5QrCodeRef.current.stop();
        html5QrCodeRef.current.clear();
      } catch {
        // ignore stop errors
      }
      html5QrCodeRef.current = null;
    }
    setActiveCameraTarget(null);
  };

  useEffect(() => {
    return () => {
      if (html5QrCodeRef.current) {
        html5QrCodeRef.current.stop().catch(() => {});
      }
    };
  }, []);

  const startCamera = async (target: CameraTarget) => {
    await stopCamera();
    if (typeof window === 'undefined' || !window.Html5Qrcode) {
      setFeedback({ type: 'err', text: 'Thư viện camera chưa sẵn sàng, vui lòng thử lại.' });
      return;
    }

    setActiveCameraTarget(target);
    setFeedback(null);

    setTimeout(async () => {
      try {
        const scanner = new window.Html5Qrcode('inventory-qr-reader');
        html5QrCodeRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 250, height: 250 } },
          (decodedText: string) => {
            const now = Date.now();
            if (decodedText === lastScanRef.current.code && now - lastScanRef.current.time < 1500) {
              return;
            }
            lastScanRef.current = { code: decodedText, time: now };
            if (window.navigator?.vibrate) window.navigator.vibrate(150);

            if (target === 'ORDER') {
              const parts = extractOrderCodes(decodedText);
              if (parts.length > 0) {
                setScannedOrders(prev => {
                  const next = [...prev];
                  parts.forEach(p => {
                    if (!next.includes(p)) next.push(p);
                  });
                  return next;
                });
              }
            } else if (target === 'CART_FOR_ORDER') {
              const normalized = normalizeOrderOrCart(decodedText);
              if (/^Xe-\d+$/i.test(normalized)) {
                setTargetInput(normalized);
                stopCamera();
              } else {
                setFeedback({ type: 'err', text: `Mã QR "${decodedText}" không phải mã Xe (Xe-***).` });
              }
            } else if (target === 'CART_FOR_LOC') {
              const normalized = normalizeOrderOrCart(decodedText);
              if (/^Xe-\d+$/i.test(normalized)) {
                setCartCode(normalized);
                stopCamera();
              } else {
                setFeedback({ type: 'err', text: `Mã QR "${decodedText}" không phải mã Xe (Xe-***).` });
              }
            } else if (target === 'LOC_FOR_ORDER') {
              setTargetInput(decodedText.trim());
              stopCamera();
            } else if (target === 'LOC_FOR_CART') {
              setCartLocation(decodedText.trim());
              stopCamera();
            }
          },
          () => {}
        );
      } catch (err) {
        setFeedback({ type: 'err', text: `Không mở được camera: ${err instanceof Error ? err.message : String(err)}` });
        setActiveCameraTarget(null);
      }
    }, 100);
  };

  const handleStartInventory = () => {
    if (!/^\d{5}$/.test(msnv.trim())) {
      setFeedback({ type: 'err', text: 'Vui lòng nhập MSNV gồm đúng 5 chữ số.' });
      return;
    }
    setFeedback(null);
    setT3t4Mode('ORDER_TO_CART');
    setScannedOrders([]);
    setOrderInput('');
    setTargetInput('');
    setCartCode('');
    setCartLocation('');
    setIsSetupDone(true);
  };

  const handleAddOrders = () => {
    const parts = extractOrderCodes(orderInput);
    if (parts.length === 0) return;

    setScannedOrders(prev => {
      const next = [...prev];
      parts.forEach(p => {
        if (!next.includes(p)) next.push(p);
      });
      return next;
    });
    setOrderInput('');
    setFeedback(null);
  };

  const handleSubmitOrders = async () => {
    if (scannedOrders.length === 0) {
      setFeedback({ type: 'err', text: 'Vui lòng quét ít nhất 1 mã đơn.' });
      return;
    }

    const isCartTarget = currentStation.hasCartFlow && t3t4Mode === 'ORDER_TO_CART';
    const rawTarget = targetInput.trim();
    if (!rawTarget) {
      setFeedback({
        type: 'err',
        text: isCartTarget ? 'Vui lòng quét mã QR trên Xe.' : 'Vui lòng nhập mã Vị trí / Kệ.',
      });
      return;
    }

    if (isCartTarget && !/^Xe-\d+$/i.test(rawTarget)) {
      setFeedback({ type: 'err', text: 'Mã xe không hợp lệ. Vui lòng quét lại mã QR trên Xe.' });
      return;
    }

    setLoading(true);
    setFeedback(null);
    try {
      if (!isOnline) {
        addToOfflineQueue({
          type: 'PROCESS_ORDERS',
          payload: {
            danhSachMa: scannedOrders,
            tramMoi: currentStation.value,
            msnv: msnv.trim(),
            viTriMoi: rawTarget,
          },
        });
        onUpdateQueueCount();
        setFeedback({
          type: 'ok',
          text: `[OFFLINE] Đã lưu ${scannedOrders.length} đơn vào ${rawTarget} (${currentStation.label}).`,
        });
      } else {
        const res = await processOrders(scannedOrders, currentStation.value, msnv.trim(), rawTarget);
        const okCount = res.filter(r => r.status === 'ok').length;
        const firstErr = res.find(r => r.status === 'error')?.msg;
        setFeedback({
          type: okCount > 0 ? 'ok' : 'err',
          text:
            okCount > 0
              ? `Đã ghi nhận ${okCount}/${scannedOrders.length} đơn tại ${currentStation.label} ➔ ${rawTarget}.`
              : `Ghi nhận 0/${scannedOrders.length} đơn. Lỗi: ${firstErr || 'Không xác định'}`,
        });
      }
      setScannedOrders([]);
      setTargetInput('');
    } catch (e) {
      setFeedback({ type: 'err', text: `Lỗi: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitCartToLoc = async () => {
    const loc = cartLocation.trim();
    if (!/^Xe-\d+$/i.test(cartCode)) {
      setFeedback({ type: 'err', text: 'Vui lòng quét mã QR trên Xe (Xe-***).' });
      return;
    }
    if (!loc) {
      setFeedback({ type: 'err', text: 'Vui lòng nhập mã Vị trí / Kệ cho xe.' });
      return;
    }

    setLoading(true);
    setFeedback(null);
    try {
      if (!isOnline) {
        addToOfflineQueue({
          type: 'UPDATE_CART_POSITION',
          payload: { maXe: cartCode, viTriMoi: loc, msnv: msnv.trim() },
        });
        onUpdateQueueCount();
        setFeedback({ type: 'ok', text: `[OFFLINE] Đã lưu ${cartCode} ➔ ${loc}.` });
      } else {
        const res = await updateCartPosition(cartCode, loc, msnv.trim());
        setFeedback({ type: res.success ? 'ok' : 'err', text: res.message });
      }
      setCartCode('');
      setCartLocation('');
    } catch (e) {
      setFeedback({ type: 'err', text: `Lỗi: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setLoading(false);
    }
  };

  // Màn hình đăng nhập / chọn khu vực gọn gàng
  if (!isSetupDone) {
    return (
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 space-y-4">
        <div className="flex items-center gap-2 text-emerald-700 font-bold text-lg">
          <ClipboardCheck className="w-5 h-5" />
          <span>ĐĂNG NHẬP KIỂM KÊ</span>
        </div>

        {feedback && (
          <div className="p-3 rounded-xl text-sm font-medium bg-red-50 text-red-800 border border-red-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}

        <div>
          <label className="block text-xs font-bold text-slate-500 uppercase mb-1">MSNV (5 số)</label>
          <input
            type="text"
            maxLength={5}
            value={msnv}
            onChange={e => setMsnv(e.target.value)}
            placeholder="Nhập MSNV..."
            className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Chọn khu vực kiểm kê</label>
          <select
            value={selectedKey}
            onChange={e => setSelectedKey(e.target.value as StationKey)}
            className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {INVENTORY_STATIONS.map(st => (
              <option key={st.key} value={st.key}>
                {st.label}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={handleStartInventory}
          className="w-full py-3 bg-emerald-600 text-white rounded-xl font-bold text-sm hover:bg-emerald-700 flex items-center justify-center gap-2"
        >
          <span>BẮT ĐẦU KIỂM KÊ</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Thanh tóm tắt nhỏ gọn */}
      <div className="bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl flex items-center justify-between text-xs">
        <div>
          <span className="font-bold text-emerald-800">{currentStation.label}</span>
          <span className="text-emerald-600 ml-2">• MSNV: {msnv}</span>
        </div>
        <button
          onClick={() => { stopCamera(); setIsSetupDone(false); setFeedback(null); }}
          className="flex items-center gap-1 text-emerald-700 font-bold hover:underline"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Đổi khu vực
        </button>
      </div>

      {/* Tách 3 phần riêng biệt cho T3, T4 */}
      {currentStation.hasCartFlow && (
        <div className="grid grid-cols-3 gap-1.5 bg-slate-200 p-1 rounded-xl">
          <button
            onClick={() => { stopCamera(); setT3t4Mode('ORDER_TO_CART'); setFeedback(null); setTargetInput(''); }}
            className={`flex items-center justify-center gap-1 py-2.5 px-1 rounded-lg text-[11px] font-bold transition-all ${
              t3t4Mode === 'ORDER_TO_CART' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Truck className="w-3.5 h-3.5 shrink-0" /> 1. Đơn ➔ Xe
          </button>
          <button
            onClick={() => { stopCamera(); setT3t4Mode('CART_TO_LOC'); setFeedback(null); }}
            className={`flex items-center justify-center gap-1 py-2.5 px-1 rounded-lg text-[11px] font-bold transition-all ${
              t3t4Mode === 'CART_TO_LOC' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
            }`}
          >
            <MapPin className="w-3.5 h-3.5 shrink-0" /> 2. Xe ➔ Vị trí
          </button>
          <button
            onClick={() => { stopCamera(); setT3t4Mode('ORDER_TO_LOC'); setFeedback(null); setTargetInput(''); }}
            className={`flex items-center justify-center gap-1 py-2.5 px-1 rounded-lg text-[11px] font-bold transition-all ${
              t3t4Mode === 'ORDER_TO_LOC' ? 'bg-white text-amber-700 shadow-sm' : 'text-slate-600'
            }`}
          >
            <MapPin className="w-3.5 h-3.5 shrink-0" /> 3. Đơn ➔ Vị trí
          </button>
        </div>
      )}

      {/* Khung Camera QR dùng chung */}
      {activeCameraTarget && (
        <div className="bg-black rounded-2xl overflow-hidden p-2 space-y-2">
          <div id="inventory-qr-reader" className="w-full rounded-xl overflow-hidden" />
          <button
            onClick={stopCamera}
            className="w-full py-2 bg-red-600 text-white rounded-xl text-xs font-bold"
          >
            ĐÓNG CAMERA
          </button>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3 rounded-xl text-sm font-medium flex items-start gap-2 ${
            feedback.type === 'ok' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> : <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Giao diện Scan đơn -> Vị trí (T1, T2, T5, T6 hoặc T3, T4 Tab 3) HOẶC Scan đơn -> Xe (T3, T4 Tab 1) */}
      {(!currentStation.hasCartFlow || t3t4Mode === 'ORDER_TO_CART' || t3t4Mode === 'ORDER_TO_LOC') && (
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 space-y-3">
          <div className="text-sm font-bold text-slate-800">
            {currentStation.hasCartFlow && t3t4Mode === 'ORDER_TO_CART'
              ? `${currentStation.label}: Scan đơn lên xe`
              : `${currentStation.label}: Scan đơn vào vị trí`}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={orderInput}
              onChange={e => setOrderInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleAddOrders(); }}
              placeholder="Quét hoặc nhập mã đơn..."
              className="flex-1 px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              onClick={handleAddOrders}
              className="px-3 py-2 bg-slate-800 text-white rounded-xl text-xs font-bold hover:bg-slate-900"
            >
              Thêm
            </button>
            <button
              onClick={() => startCamera('ORDER')}
              title="Quét bằng camera điện thoại"
              className="px-3 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 flex items-center gap-1"
            >
              <Camera className="w-4 h-4" />
            </button>
          </div>

          {scannedOrders.length > 0 && (
            <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 max-h-40 overflow-y-auto space-y-1">
              <div className="text-xs font-bold text-slate-500 mb-1">Đã quét ({scannedOrders.length} đơn):</div>
              {scannedOrders.map(code => (
                <div key={code} className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono">
                  <span>{code}</span>
                  <button onClick={() => setScannedOrders(prev => prev.filter(c => c !== code))} className="text-slate-400 hover:text-red-500">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
              {currentStation.hasCartFlow && t3t4Mode === 'ORDER_TO_CART' ? 'Mã Xe (Bắt buộc quét QR trên xe)' : 'Mã Vị trí / Kệ (Nhập tùy thích)'}
            </label>
            {currentStation.hasCartFlow && t3t4Mode === 'ORDER_TO_CART' ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={targetInput}
                  placeholder="Bấm nút QR để quét mã Xe..."
                  className="flex-1 px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono bg-slate-100 text-slate-800 cursor-not-allowed"
                />
                <button
                  onClick={() => startCamera('CART_FOR_ORDER')}
                  className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 flex items-center gap-1.5"
                >
                  <Camera className="w-4 h-4" /> Quét QR Xe
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={targetInput}
                  onChange={e => setTargetInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleSubmitOrders(); }}
                  placeholder="Nhập hoặc quét QR Vị trí / Kệ..."
                  className="flex-1 px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  onClick={() => startCamera('LOC_FOR_ORDER')}
                  title="Quét QR Vị trí"
                  className="px-3 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 flex items-center gap-1"
                >
                  <Camera className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <button
            disabled={loading || scannedOrders.length === 0 || !targetInput.trim()}
            onClick={handleSubmitOrders}
            className="w-full py-3 bg-emerald-600 text-white rounded-xl font-bold text-sm hover:bg-emerald-700 disabled:opacity-50"
          >
            {loading ? 'Đang lưu...' : (currentStation.hasCartFlow && t3t4Mode === 'ORDER_TO_CART') ? 'XÁC NHẬN ĐÓNG LÊN XE' : 'XÁC NHẬN VÀO VỊ TRÍ'}
          </button>
        </div>
      )}

      {/* Giao diện Scan xe -> Vị trí (Chỉ T3, T4 Tab 2) */}
      {currentStation.hasCartFlow && t3t4Mode === 'CART_TO_LOC' && (
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-blue-200 space-y-3">
          <div className="text-sm font-bold text-blue-800">{currentStation.label}: Scan xe vào vị trí</div>

          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Bước 1: Mã Xe (Bắt buộc quét QR trên xe)</label>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={cartCode}
                placeholder="Bấm nút QR để quét mã Xe..."
                className="flex-1 px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono bg-slate-100 text-slate-800 cursor-not-allowed"
              />
              <button
                onClick={() => startCamera('CART_FOR_LOC')}
                className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 flex items-center gap-1.5"
              >
                <Camera className="w-4 h-4" /> Quét QR Xe
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Bước 2: Mã Vị trí / Kệ (Nhập hoặc quét QR)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={cartLocation}
                onChange={e => setCartLocation(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleSubmitCartToLoc(); }}
                placeholder="Nhập hoặc quét QR Vị trí / Kệ..."
                className="flex-1 px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                onClick={() => startCamera('LOC_FOR_CART')}
                title="Quét QR Vị trí"
                className="px-3 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 flex items-center gap-1"
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>
          </div>

          <button
            disabled={loading || !cartCode.trim() || !cartLocation.trim()}
            onClick={handleSubmitCartToLoc}
            className="w-full py-3 bg-blue-600 text-white rounded-xl font-bold text-sm hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? 'Đang lưu...' : 'XÁC NHẬN GÁN XE VÀO VỊ TRÍ'}
          </button>
        </div>
      )}
    </div>
  );
}
