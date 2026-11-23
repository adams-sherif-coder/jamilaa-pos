import {demoRequest} from '../demo/data';
export const origin='';
let listener=()=>{};
export const onTransport=fn=>{listener=fn};
export const csrf=async()=>{};
export async function api(path,options){const result=await demoRequest(path,options);listener({network:'online',lastSuccess:new Date().toISOString()});return result;}
export function publicSale(sale) {
  return {
    id: sale.id,
    number: sale.number,
    channel: sale.channel,
    status: sale.status,
    total_minor: sale.total_minor,
    completed_at: sale.completed_at,
    payments: sale.payments,
    customer: sale.customer ? { name: sale.customer.name } : null,
    items: sale.items?.map(
      ({
        id,
        piece_id,
        paid_minor,
        regular_minor,
        earned_points,
        redeemed_points,
        return_days,
        snapshot,
      }) => ({
        id,
        piece_id,
        paid_minor,
        regular_minor,
        earned_points,
        redeemed_points,
        return_days,
        snapshot: {
          name_ar: snapshot?.name_ar,
          barcode: snapshot?.barcode,
          color: snapshot?.color,
          size: snapshot?.size,
        },
      })
    ),
  }
}
