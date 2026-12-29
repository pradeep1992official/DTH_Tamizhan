import { describe,it,expect } from 'vitest';
import { categories,isShopPinServiceable,checkShopItems,defaultShopSettings,nextShopStatuses,readyToOpen,shopOrderSchema,shopProductSchema,shopMoney } from '../src/lib/shop';
import { pageMetadata } from '../src/lib/pageMetadata';

const product={sku:'REMOTE-001',name:'Fixture remote',nameTa:'',category:categories[0],description:'',descriptionTa:'',compatibility:'',compatibilityTa:'',price:25000,stock:3,active:true,image:'',revision:1};
const request={requestId:'11111111-1111-4111-8111-111111111111',items:[{sku:product.sku,quantity:1,price:25000}],name:'Test Customer',phone:'9876543210',address:'Fixture address',city:'Coimbatore',state:'Tamil Nadu',pincode:'641001',policyRevision:1,shippingFee:5000,acceptPolicies:true};
describe('shop invariants',()=>{
  it('defaults to closed and requires approved bilingual policies',()=>{
    expect(defaultShopSettings.open).toBe(false);expect(readyToOpen(defaultShopSettings)).toBe(false);
    const bilingual={en:'Provided policy',ta:'விதி'};
    expect(readyToOpen({...defaultShopSettings,shipping:bilingual,returns:bilingual,refunds:bilingual,serviceablePins:['641001'],deliveryDaysMin:2,deliveryDaysMax:5,returnWindowDays:7,refundDaysMax:7})).toBe(true);
    expect(readyToOpen({...defaultShopSettings,shipping:bilingual,returns:bilingual,refunds:{en:'A',ta:''}})).toBe(false);
  });
  it('blocks unconfigured or non-serviceable PIN codes',()=>{expect(isShopPinServiceable('641001',[])).toBe(false);expect(isShopPinServiceable('641001',['641001'])).toBe(true);expect(isShopPinServiceable('641002',['641001'])).toBe(false);expect(isShopPinServiceable('641002',['641'])).toBe(true);expect(isShopPinServiceable('641',['641'])).toBe(false);});
  it('supports Tamil Nadu delivery PINs without a custom list',()=>{
    expect(isShopPinServiceable('600001',[],'tamil_nadu')).toBe(true);
    expect(isShopPinServiceable('641004',[],'tamil_nadu')).toBe(true);
    expect(isShopPinServiceable('629001',[],'tamil_nadu')).toBe(true);
    expect(isShopPinServiceable('605001',['605'],'tamil_nadu')).toBe(false);
    expect(isShopPinServiceable('641999',['641'],'tamil_nadu')).toBe(false);
  });
  it('validates SKU, stock, price and photo destination',()=>{
    const {revision,...input}=product;
    expect(shopProductSchema.parse({...input,sku:'remote-001'}).sku).toBe(product.sku);
    expect(shopProductSchema.safeParse({...input,stock:-1}).success).toBe(false);
    expect(shopProductSchema.safeParse({...input,price:0}).success).toBe(false);
    expect(shopProductSchema.safeParse({...input,image:'https://bad.example/a.png'}).success).toBe(false);
  });
  it('rejects client price manipulation, insufficient stock and archived products',()=>{
    expect(checkShopItems(request.items,[product])).toEqual([{...request.items[0],name:product.name}]);
    expect(()=>checkShopItems([{...request.items[0],price:1}],[product])).toThrow('price changed');
    expect(()=>checkShopItems([{...request.items[0],quantity:4}],[product])).toThrow('insufficient stock');
    expect(()=>checkShopItems(request.items,[{...product,active:false}])).toThrow('unavailable');
  });
  it('requires affirmative policy consent, valid address and distinct SKUs',()=>{
    expect(shopOrderSchema.safeParse(request).success).toBe(true);
    expect(shopOrderSchema.safeParse({...request,acceptPolicies:false}).success).toBe(false);
    expect(shopOrderSchema.safeParse({...request,pincode:'123'}).success).toBe(false);
    expect(shopOrderSchema.safeParse({...request,items:[request.items[0],request.items[0]]}).success).toBe(false);
  });
  it('enforces order state transitions and correct paise conversion',()=>{
    expect(nextShopStatuses('requested')).toEqual(['confirmed','cancelled']);
    expect(nextShopStatuses('confirmed')).toEqual(['shipped','cancelled']);
    expect(nextShopStatuses('packed')).toEqual(['shipped','cancelled']);
    expect(nextShopStatuses('delivered')).toEqual(['returned']);
    expect(nextShopStatuses('returned')).toEqual([]);
    expect(shopMoney(25000)).toContain('250');
  });
  it('adds shop routes without exposing private orders to indexing',()=>{
    for(const p of ['/shop','/shop/cart','/shop/orders','/shop/policies/shipping','/admin/shop'])expect(pageMetadata(p,'en',true).status).toBe(200);
    expect(pageMetadata('/shop/orders','en',true).noindex).toBe(true);
    expect(pageMetadata('/admin/shop','en',true).noindex).toBe(true);
    expect(pageMetadata('/shop/not-found','en',true).status).toBe(404);
  });
});
