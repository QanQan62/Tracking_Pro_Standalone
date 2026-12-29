'use server';

import { db, sharedDb, sharedClient } from './db';
import { trackingCarts, trackingOrders, trackingLogs } from '@/db/schema';
import { eq, or, not, inArray } from 'drizzle-orm';

import { TRAM } from './constants';

/**
 * Trả về thời gian hiện tại theo múi giờ Việt Nam (GMT+7)
 * Định dạng: "2026-04-20T09:54:49+07:00"
 */
function getVNTime(): string {
  return new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).replace(' ', 'T') + '+07:00';
}

/**
 * Hàm hỗ trợ parse ngày tháng an toàn, tự động fix lỗi dư ':00' của dữ liệu cũ
 */
function parseDateString(dateStr: string): Date {
  if (!dateStr) return new Date();
  if (dateStr.endsWith(':00+07:00')) {
    dateStr = dateStr.replace(/:00\+07:00$/, '+07:00');
  }
  return new Date(dateStr);
}

export async function updateCartPosition(maXe: string, viTriMoi: string, msnv: string) {
  const thoiGian = getVNTime();
  let maXeNormalized = maXe.trim();
  
  // Chuẩn hóa mã xe: "Xe - 123" -> "Xe-123"
  const xeMatch = maXeNormalized.match(/^Xe\s*-?\s*(\d+)$/i);
  if (xeMatch) {
    maXeNormalized = `Xe-${xeMatch[1]}`;
  }
  
  try {
    // Tìm kiếm linh hoạt: chấp nhận Xe-***, XE-*** hoặc Xe - *** (nếu đã lỡ lưu)
    const existing = await db.select().from(trackingCarts)
      .where(or(
        eq(trackingCarts.code, maXeNormalized),
        eq(trackingCarts.code, maXeNormalized.toUpperCase()),
        eq(trackingCarts.code, maXeNormalized.replace("Xe-", "Xe - "))
      ))
      .get();

    if (existing) {
      await db.update(trackingCarts)
        .set({
          location: viTriMoi,
          updatedBy: msnv,
          updatedAt: thoiGian
        })
        .where(eq(trackingCarts.code, existing.code));
    } else {
      await db.insert(trackingCarts).values({
        code: maXeNormalized,
        location: viTriMoi,
        updatedBy: msnv,
        updatedAt: thoiGian
      });
    }

    return { success: true, message: `✅ Đã gán ${maXeNormalized} vào ${viTriMoi}` };
  } catch (error: any) {
    const causeMsg = error?.cause?.message || error?.cause || '';
    const detail = causeMsg ? `${error?.message} (${causeMsg})` : (error instanceof Error ? error.message : String(error));
    return { success: false, message: `❌ Lỗi: ${detail}` };
  }
}

export async function processOrders(
  danhSachMa: string[],
  tramMoi: string,
  msnv: string,
  viTriMoi: string,
  loaiHangInput?: string,
  ghiChu?: string
) {
  const thoiGian = getVNTime();
  const ketQuaXuLy = [];

  // Lưu ý: KHÔNG cập nhật tracking_carts tại đây.
  // Vị trí xe chỉ được cập nhật qua chức năng MAP_CART_TO_LOC (gán xe vào kệ cụ thể).

  for (const maDon of danhSachMa) {
    const maTrim = maDon.trim();
    if (!maTrim) continue;

    try {
      const existing = await db.select().from(trackingOrders).where(eq(trackingOrders.orderCode, maTrim)).get();

      let finalLoaiHang = existing?.category || "";
      if (tramMoi === TRAM.T1 && loaiHangInput) finalLoaiHang = loaiHangInput;

      if (!finalLoaiHang) {
        if (tramMoi === TRAM.T1 || tramMoi === TRAM.T6) finalLoaiHang = loaiHangInput || "Chưa phân loại";
        else if ([TRAM.T2, TRAM.T3, TRAM.T4].includes(tramMoi as any)) finalLoaiHang = "Hàng Khuôn";
        else if (tramMoi === TRAM.T5) finalLoaiHang = "Hàng Die-cut";
        else finalLoaiHang = "Chưa phân loại";
      }

      let locationText = viTriMoi;
      if (ghiChu) locationText += ` (Ghi chú: ${ghiChu})`;

      if (!existing) {
        await db.insert(trackingOrders).values({
          orderCode: maTrim,
          category: finalLoaiHang,
          msnv: msnv,
          station: tramMoi,
          location: locationText,
          updatedAt: thoiGian
        });

        await db.insert(trackingLogs).values({
          timestamp: thoiGian,
          orderCode: maTrim,
          action: "Khởi tạo",
          fromStation: "N/A",
          toStation: tramMoi,
          note: `${locationText} (bởi ${msnv})`
        });

        ketQuaXuLy.push({ ma: maTrim, status: "ok", msg: `Đã nhận (${finalLoaiHang})` });
      } else {
        const tramCu = existing.station;
        const viTriCu = existing.location || "";
        const viTriFinal = (tramMoi === tramCu && !viTriCu.includes(viTriMoi)) ? `${viTriCu}, ${locationText}` : locationText;
        const msgAction = (tramMoi === tramCu) ? "Cập nhật" : "Di chuyển";

        await db.update(trackingOrders)
          .set({
            category: finalLoaiHang,
            msnv: msnv,
            station: tramMoi,
            location: viTriFinal,
            updatedAt: thoiGian
          })
          .where(eq(trackingOrders.orderCode, maTrim));

        await db.insert(trackingLogs).values({
          timestamp: thoiGian,
          orderCode: maTrim,
          action: msgAction,
          fromStation: tramCu || "N/A",
          toStation: tramMoi,
          note: `${viTriFinal} (bởi ${msnv})`
        });

        ketQuaXuLy.push({ ma: maTrim, status: "ok", msg: (tramMoi === tramCu) ? "➕ Cập nhật" : `➡ ${tramMoi}` });
      }
    } catch (error: any) {
      const envHint = !process.env.TURSO_DATABASE_URL ? ' [THIẾU TURSO_DATABASE_URL]' : '';
      const causeMsg = error?.cause?.message || error?.cause?.code || (error?.cause ? String(error.cause) : '');
      const detail = (causeMsg ? `${error?.message} (${causeMsg})` : String(error)) + envHint;
      ketQuaXuLy.push({ ma: maTrim, status: "error", msg: detail });
    }
  }

  return ketQuaXuLy;
}

export async function syncOrdersWithMasterData() {
  // [DEACTIVATED] OVN master data hiện không còn được cập nhật nên tạm tắt chức năng đối chiếu tự động sang Trạm 6.
  // Giữ nguyên logic bên dưới để có thể kích hoạt lại khi cần.
  return;

  const thoiGian = getVNTime();
  try {
    // 1. Lấy danh sách đơn hàng trong hệ thống (trừ những đơn đã hoàn thành/vào kho)
    const orders = await db.select().from(trackingOrders).all();
    if (orders.length === 0) return;

    // 2. Lọc ra các đơn chưa tới Trạm 6
    // Include T4 so they can move to T6 (status >= 6)
    const pendingOrders = orders.filter(o => !o.station?.startsWith("Trạm 6"));
    if (pendingOrders.length === 0) return;

    const codes = pendingOrders.map(o => o.orderCode);
    
    // 3. Truy vấn Master Data (OVN_DATA) theo lô để tối ưu
    const masterRes = await sharedClient.execute({
      sql: `SELECT "PRO ORDER" as code, Status, "LINE CODE" as lineCode FROM OVN_DATA WHERE "PRO ORDER" IN (${codes.map(() => '?').join(',')})`,
      args: codes
    });

    const statusMap = new Map();
    masterRes.rows.forEach((row: any) => statusMap.set(row.code, { status: row.Status, lineCode: row.lineCode }));

    // 4. Cập nhật những đơn có Status >= 6
    for (const order of pendingOrders) {
      const mData = statusMap.get(order.orderCode);
      if (mData && mData.status) {
        // Lấy số đầu tiên của Status (ví dụ "9.STORED" -> 9, "6.MOLD_OUT" -> 6)
        const statusNum = parseInt(String(mData.status));
        if (!isNaN(statusNum) && statusNum >= 6) {
          const lineCode = mData.lineCode ? String(mData.lineCode).trim() : "";
          const locationText = lineCode ? `Đã vào line ${lineCode}` : "Đã vào line";
          
          let newStation: string = TRAM.T4;
          if (statusNum > 6) {
             newStation = lineCode ? `Trạm 6: Kho tạm của ${lineCode}` : `Trạm 6: Kho tạm`;
          }

          if (order.station !== newStation || order.location !== locationText) {
            await db.update(trackingOrders)
              .set({
                station: newStation,
                category: "Hàng Khuôn",
                location: locationText,
                updatedAt: thoiGian
              })
              .where(eq(trackingOrders.orderCode, order.orderCode));

            await db.insert(trackingLogs).values({
              timestamp: thoiGian,
              orderCode: order.orderCode,
              action: "Auto Sync",
              fromStation: order.station || "N/A",
              toStation: newStation,
              note: `${locationText} (Hàng Khuôn) - Master Status: ${mData.status}`
            });
          }
        }
      } else if (!mData && order.station === TRAM.T4) {
        // Nếu đơn ở Trạm 4 nhưng KHÔNG có trong master data -> mặc định là 9 (STORED)
        const newStation = `Trạm 6: Kho tạm`;
        const locationText = "Đã vào line";
        
        await db.update(trackingOrders)
          .set({
             station: newStation,
             location: locationText,
             updatedAt: thoiGian
          })
          .where(eq(trackingOrders.orderCode, order.orderCode));

        await db.insert(trackingLogs).values({
          timestamp: thoiGian,
          orderCode: order.orderCode,
          action: "Auto Sync",
          fromStation: order.station || "N/A",
          toStation: newStation,
          note: `${locationText} (Hàng Khuôn) - Master Status: assumed 9 (Stored)`
        });
      }
    }
  } catch (error) {
    console.error("Sync error:", error);
  }
}

export async function lookupOrder(maDonInput: string) {
  if (!maDonInput) return null;

  const tuKhoa = maDonInput.trim().toUpperCase();
  
  // Tự động sync trước khi tra cứu để có data mới nhất
  await syncOrdersWithMasterData();
  
  try {
    const info = await db.select().from(trackingOrders).where(eq(trackingOrders.orderCode, tuKhoa)).get();
    if (!info) return null;

    // LOGIC BẮC CẦU: kiểm tra nếu vị trí đơn đang là một hoặc nhiều chiếc xe
    let vitriDisplay = info.location || "";
    let tramDisplay = info.station || "";

    // Tìm tất cả mã xe trong chuỗi vị trí (ví dụ: "Xe-123, Xe-456")
    const allXeMatches = vitriDisplay.match(/Xe\s*-?\s*(\d+)/gi);
    
    if (allXeMatches && allXeMatches.length > 0) {
      const resolvedLocations: string[] = [];
      const cartCodes: string[] = [];

      for (const rawXe of allXeMatches) {
        const numMatch = rawXe.match(/\d+/);
        if (!numMatch) continue;
        
        const maXeScan = `Xe-${numMatch[0]}`;
        cartCodes.push(maXeScan);

        const cartInfo = await db.select().from(trackingCarts)
          .where(or(
            eq(trackingCarts.code, maXeScan),
            eq(trackingCarts.code, maXeScan.toUpperCase()),
            eq(trackingCarts.code, maXeScan.replace("Xe-", "Xe - "))
          ))
          .get();

        if (cartInfo && cartInfo.location) {
          const isStation = Object.values(TRAM).includes(cartInfo.location as any);
          
          let isValidCartLocation = true;
          if (cartInfo.updatedAt && info.updatedAt) {
             const cartTime = parseDateString(cartInfo.updatedAt).getTime();
             const orderTime = parseDateString(info.updatedAt).getTime();
             if (cartTime < orderTime) {
                isValidCartLocation = false;
             }
          }

          if (!isStation && isValidCartLocation) {
            resolvedLocations.push(`${cartInfo.location} (trên ${maXeScan})`);
          } else {
            resolvedLocations.push(maXeScan);
          }
        } else {
          resolvedLocations.push(maXeScan);
        }
      }

      if (resolvedLocations.length > 0) {
        vitriDisplay = resolvedLocations.join(", ");
      }
    }

    const logs = await db.select()
      .from(trackingLogs)
      .where(eq(trackingLogs.orderCode, tuKhoa))
      .orderBy(trackingLogs.timestamp)
      .all();

    // Hiển thị thời gian theo múi giờ Việt Nam (GMT+7)
    const formattedLogs = logs.reverse().map(l => ({
      tg: parseDateString(l.timestamp).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
      hanhdong: l.action,
      tu: l.fromStation,
      den: l.toStation,
      vitri: l.note
    }));

    // Missing steps logic
    const flowChuan = (info.category === "Hàng Die-cut") 
      ? [TRAM.T1, TRAM.T5, TRAM.T6] 
      : [TRAM.T1, TRAM.T2, TRAM.T3, TRAM.T4, TRAM.T6];
    
    const cacTramDaQua = logs.flatMap(l => [l.fromStation, l.toStation]);
    const currentIdx = flowChuan.indexOf(tramDisplay as any);
    const missingSteps = [];
    if (currentIdx > 0) {
      for (let k = 0; k < currentIdx; k++) {
        if (!cacTramDaQua.includes(flowChuan[k])) {
          missingSteps.push(flowChuan[k]);
        }
      }
    }

    return {
      info: {
        ...info,
        tram: tramDisplay,
        vitri: vitriDisplay,
        tg: info.updatedAt ? parseDateString(info.updatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : ""
      },
      logs: formattedLogs,
      missing: missingSteps
    };
  } catch (error) {
    console.error("Lookup error:", error);
    return null;
  }
}

export async function getTrackingReport(startDate?: string, endDate?: string) {
  // Sync dữ liệu trước khi chạy báo cáo
  await syncOrdersWithMasterData();

  try {
    let orders = await db.select().from(trackingOrders).all();
    
    if (startDate || endDate) {
      orders = orders.filter(o => {
        if (!o.updatedAt) return false;
        // Parse the timestamp string (e.g. 2026-04-20T09:54:49+07:00) into a comparable value
        const orderTime = parseDateString(o.updatedAt).getTime();
        
        let valid = true;
        if (startDate) {
          const start = new Date(`${startDate}T00:00:00+07:00`).getTime();
          if (orderTime < start) valid = false;
        }
        if (endDate) {
          const end = new Date(`${endDate}T23:59:59+07:00`).getTime();
          if (orderTime > end) valid = false;
        }
        return valid;
      });
    }

    const logs = await db.select().from(trackingLogs).orderBy(trackingLogs.timestamp).all();
    const carts = await db.select().from(trackingCarts).all();

    // Map carts for quick lookup
    const cartMap = new Map();
    carts.forEach(c => cartMap.set(c.code, c));

    // Group logs by orderCode
    const logsByOrder: Record<string, any[]> = {};
    logs.forEach(log => {
      if (!logsByOrder[log.orderCode]) {
        logsByOrder[log.orderCode] = [];
      }
      logsByOrder[log.orderCode].push(log);
    });

    const reportData = orders.map((order, index) => {
      const orderLogs = logsByOrder[order.orderCode] || [];
      
      const getStationData = (stationKey: keyof typeof TRAM) => {
        const stationName = TRAM[stationKey];
        
        // Find the latest log for this station
        const stationLog = [...orderLogs].reverse().find(l => l.toStation === stationName);
        
        if (!stationLog) {
          // Special logic for T4: if no T4 log, check if it's in a cart from T3
          if (stationKey === 'T4') {
            const t3Log = [...orderLogs].reverse().find(l => l.toStation === TRAM.T3);
            if (t3Log) {
              const xeMatch = t3Log.note?.match(/Xe\s*-?\s*(\d+)/i);
              if (xeMatch) {
                const maXe = `Xe-${xeMatch[1]}`;
                const cartInfo = cartMap.get(maXe);
                if (cartInfo && cartInfo.location && !Object.values(TRAM).includes(cartInfo.location as any)) {
                  let isValidCartLocation = true;
                  if (cartInfo.updatedAt && t3Log.timestamp) {
                     const cartTime = parseDateString(cartInfo.updatedAt).getTime();
                     const logTime = parseDateString(t3Log.timestamp).getTime();
                     if (cartTime < logTime) {
                        isValidCartLocation = false;
                     }
                  }
                  if (isValidCartLocation) {
                    const time = cartInfo.updatedAt ? parseDateString(cartInfo.updatedAt).toLocaleString('vi-VN', { 
                      timeZone: 'Asia/Ho_Chi_Minh',
                      hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric'
                    }) : "N/A";
                    const byStr = cartInfo.updatedBy ? ` (bởi ${cartInfo.updatedBy})` : "";
                    return `${cartInfo.location} (Xe: ${maXe})${byStr} - ${time}`;
                  }
                }
              }
            }
          }
          return "";
        }
        
        const time = parseDateString(stationLog.timestamp).toLocaleString('vi-VN', { 
          timeZone: 'Asia/Ho_Chi_Minh',
          hour: '2-digit',
          minute: '2-digit',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric'
        });

        // Nếu log của trạm có gắn mã Xe (ví dụ T3, T4), kiểm tra xem xe đã được scan vào vị trí chưa
        const xeMatch = stationLog.note?.match(/Xe\s*-?\s*(\d+)/i);
        if (xeMatch) {
          const maXe = `Xe-${xeMatch[1]}`;
          const cartInfo =
            cartMap.get(maXe) ||
            cartMap.get(maXe.toUpperCase()) ||
            cartMap.get(maXe.replace("Xe-", "Xe - "));
          if (cartInfo && cartInfo.location && !Object.values(TRAM).includes(cartInfo.location as any)) {
            let isValidCartLocation = true;
            if (cartInfo.updatedAt && stationLog.timestamp) {
              const cartTime = parseDateString(cartInfo.updatedAt).getTime();
              const logTime = parseDateString(stationLog.timestamp).getTime();
              if (cartTime < logTime) {
                isValidCartLocation = false;
              }
            }
            if (isValidCartLocation) {
              const cartTimeStr = cartInfo.updatedAt
                ? parseDateString(cartInfo.updatedAt).toLocaleString('vi-VN', {
                    timeZone: 'Asia/Ho_Chi_Minh',
                    hour: '2-digit',
                    minute: '2-digit',
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  })
                : time;
              const byStr = cartInfo.updatedBy ? ` (bởi ${cartInfo.updatedBy})` : "";
              return `${cartInfo.location} (trên ${maXe})${byStr} - ${stationLog.note} - ${cartTimeStr}`;
            }
          }
        }
        
        return `${stationLog.note} - ${time}`;
      };

      const t1Data = getStationData('T1');
      const t2Data = getStationData('T2');
      const t3Data = getStationData('T3');
      const t4Data = getStationData('T4');
      const t5Data = getStationData('T5');
      const t6Data = getStationData('T6');

      // Determine latest station info based on the most recent scan (order.station)
      const latestStation = order.station || "";
      const stationKeyMap: Record<string, string> = {
        [TRAM.T1]: t1Data,
        [TRAM.T2]: t2Data,
        [TRAM.T3]: t3Data,
        [TRAM.T4]: t4Data,
        [TRAM.T5]: t5Data,
        [TRAM.T6]: t6Data,
      };
      let latestStatus = stationKeyMap[latestStation] || "";
      if (!latestStatus && order.location) {
        const time = order.updatedAt
          ? parseDateString(order.updatedAt).toLocaleString('vi-VN', {
              timeZone: 'Asia/Ho_Chi_Minh',
              hour: '2-digit',
              minute: '2-digit',
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
            })
          : "";
        latestStatus = time ? `${order.location} - ${time}` : order.location;
      }

      return {
        "STT": index + 1,
        "Mã Đơn": order.orderCode,
        "Trạm Hiện Tại": latestStation,
        "Trạng Thái Hiện Tại": latestStatus,
        "Trạm 1: Khu vực Dán": t1Data,
        "Trạm 2: Khu vực Cắt": t2Data,
        "Trạm 3: Khu vực Thành hình": t3Data,
        "Trạm 4: Khu vực Hàng khuôn": t4Data,
        "Trạm 5: Khu vực Hàng Die-cut": t5Data,
        "Trạm 6: Kho tạm": t6Data,
      };
    });

    return reportData;
  } catch (error: any) {
    console.error("Report error:", error);
    const causeMsg = error?.cause?.message || error?.cause?.code || (error?.cause ? String(error.cause) : '');
    throw new Error(causeMsg ? `${error?.message} (${causeMsg})` : String(error));
  }
}

export async function getDashboardStats(fromDateStr?: string, toDateStr?: string) {
  await syncOrdersWithMasterData();

  const vnTimeFull = getVNTime(); 
  const targetDateFrom = fromDateStr || vnTimeFull.substring(0, 10);
  const targetDateTo = toDateStr || targetDateFrom;
  
  const logs = await db.select().from(trackingLogs).all();
  
  const lenXeSet = new Set<string>();
  const vaoViTriSet = new Set<string>();
  const t4VaoViTriSet = new Set<string>();
  const t4VaoLineSet = new Set<string>();

  logs.forEach(log => {
    const logDate = parseDateString(log.timestamp).toLocaleString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).substring(0, 10);
    if (logDate < targetDateFrom || logDate > targetDateTo) return;

    const isT4OrT6 = log.toStation === TRAM.T4 || log.toStation?.startsWith("Trạm 6");
    const isLine = log.action === "Auto Sync" || (log.note && log.note.includes("Đã vào line"));

    if (isT4OrT6) {
      if (isLine) {
        t4VaoLineSet.add(log.orderCode);
      } else {
        t4VaoViTriSet.add(log.orderCode);
      }
    }

    if (log.note && log.note.match(/Xe\s*-?\s*\d+/i)) {
      lenXeSet.add(log.orderCode);
    } else if (!isLine) {
      vaoViTriSet.add(log.orderCode);
    }
  });

  return [
    { name: 'Quét lên xe', value: lenXeSet.size, fill: '#3b82f6' },
    { name: 'Vào vị trí (T1-T6)', value: vaoViTriSet.size, fill: '#f59e0b' },
    { name: 'T4: Vào vị trí', value: t4VaoViTriSet.size, fill: '#10b981' },
    { name: 'T4: Vào line (Auto)', value: t4VaoLineSet.size, fill: '#8b5cf6' }
  ];
}
