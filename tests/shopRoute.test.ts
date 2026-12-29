import express from 'express';
import { beforeEach,expect,it,vi } from 'vitest';
const dbMock=vi.hoisted(()=>({admin:vi.fn(),auth:vi.fn(),db:vi.fn()}));
vi.mock('../server/middleware/auth',()=>({isCallerAdminAuthorized:dbMock.admin,verifyAuthToken:dbMock.auth,getAdminFirestore:dbMock.db}));
import { shopRouter } from '../server/routes/shop';
import { defaultShopSettings } from '../src/lib/shop';
beforeEach(()=>{vi.clearAllMocks();dbMock.admin.mockResolvedValue({authorized:false});dbMock.auth.mockResolvedValue(null);});
async function call(path:string,method='GET',body?:unknown){
 const app=express();app.use(express.json());app.use(shopRouter);const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 try{const res=await fetch('http://127.0.0.1:'+(server.address() as {port:number}).port+path,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,body:await res.json()};}
 finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
}
it('rejects unauthenticated requests and all shop administration routes before reading storage',async()=>{
 expect((await call('/api/shop/orders')).status).toBe(401);
 expect((await call('/api/shop/orders','POST',{})).status).toBe(401);
 expect((await call('/api/admin/shop')).status).toBe(403);
 expect((await call('/api/admin/shop/products/TEST','PUT',{})).status).toBe(403);
 expect((await call('/api/admin/shop/orders/TEST','PUT',{})).status).toBe(403);
 expect(dbMock.db).not.toHaveBeenCalled();
});
it('does not expose draft policy text or stock to guests while shop is closed',async()=>{
 const {revision,...fields}=defaultShopSettings;
 const data={...fields,revision:2,shipping:{en:'draft',ta:'draft'}};
 const get=vi.fn().mockResolvedValue({data:()=>data});
 const collection=vi.fn().mockReturnValue({doc:()=>({get})});
 dbMock.db.mockReturnValue({collection});
 const r=await call('/api/shop/catalog');
 expect(r.status).toBe(200);expect(r.body.settings.shipping.en).toBe('');expect(r.body.products).toEqual([]);
 expect(collection).toHaveBeenCalledTimes(1);
});
