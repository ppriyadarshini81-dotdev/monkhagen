import { of } from 'rxjs';
import { Product } from '../../models/product.model';
import { ProductService } from '../../services/product.service';
import { AdminComponent } from './admin.component';

describe('Admin discounted selling prices', () => {
  let admin: AdminComponent;
  let catalog: jasmine.SpyObj<ProductService>;
  beforeEach(() => {
    catalog = jasmine.createSpyObj<ProductService>('ProductService', ['createProduct', 'updateProduct', 'getAdminProducts', 'getAdminProduct']);
    catalog.createProduct.and.returnValue(of({} as Product)); catalog.getAdminProducts.and.returnValue(of([]));
    admin = new AdminComponent(catalog, {} as never, {} as never, {} as never, {} as never,
      {} as never, {} as never, {} as never, {} as never);
    admin.sizes = [{ id: 'size-m', name: 'M', isActive: true }];
    admin.colors = [{ id: 'black', name: 'Black', isActive: true }];
    Object.assign(admin.form, { name: 'Test Tee', price: 1499, salePrice: 999, categoryId: 'tees', sizeIds: ['size-m'], colorIds: ['black'],
      sizeInventory: { 'size-m': { stock: 5, threshold: 1, configured: true } } });
  });
  it('calculates the percentage and sends the exact selling price without a percentage input', () => {
    expect(admin.discountPercentPreview).toBe(33.36);
    admin.save();
    const payload = catalog.createProduct.calls.mostRecent().args[0];
    expect(payload.basePrice).toBe(1499); expect(payload.salePrice).toBe(999);
    expect(payload.discountPercent).toBeUndefined();
  });
  it('rejects invalid or above-MRP prices before saving', () => {
    for (const salePrice of [0, -1, 1500, 999.999, Infinity]) {
      admin.form.salePrice = salePrice; admin.save();
      expect(catalog.createProduct).not.toHaveBeenCalled(); expect(admin.error).toContain('discounted price');
    }
  });
  it('clears a discount by sending a null selling price', () => {
    admin.form.salePrice = null; admin.save();
    expect(catalog.createProduct.calls.mostRecent().args[0].salePrice).toBeNull();
    expect(admin.discountPercentPreview).toBe(0);
  });
  it('opens existing percentage-discounted products with their equivalent selling price', () => {
    const product = { id: 'tee', name: 'Test Tee', basePrice: 1499, discountPercent: 30, categoryId: 'tees', description: '',
      images: [], sizeIds: [], colorIds: [], featured: false } as unknown as Product;
    catalog.getAdminProduct.and.returnValue(of(product));
    admin.editProduct(product); expect(admin.form.salePrice).toBe(1049.3);
    catalog.getAdminProduct.and.returnValue(of({ ...product, salePrice: 999 }));
    admin.editProduct(product); expect(admin.form.salePrice).toBe(999);
  });
});
