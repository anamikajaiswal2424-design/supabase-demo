export function paymentVerificationCriteria(body={}){
 const orderId=typeof body.orderId==='string'?body.orderId.trim():'';
 const comment=String(body.comment||body.remark||orderId).trim();
 const amount=Number(body.expectedAmount);
 if(!/^\d{5}$/.test(orderId)||comment!==orderId)throw new Error('The payment comment must match this website order ID.');
 if(!Number.isFinite(amount)||amount<=0||!Number.isSafeInteger(Math.round(amount*100))||Math.abs(amount*100-Math.round(amount*100))>0.00001)throw new Error('A valid expected payment amount is required.');
 return {orderId,comment,amount,amountPaise:Math.round(amount*100),status:'SUCCESS'};
}
