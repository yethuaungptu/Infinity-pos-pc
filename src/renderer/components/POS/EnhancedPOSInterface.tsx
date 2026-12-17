import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ShoppingCartIcon,
  CreditCardIcon,
  PrinterIcon,
  UserIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  CurrencyDollarIcon,
  BuildingOfficeIcon,
  PauseIcon,
  ArrowUturnLeftIcon,
  QrCodeIcon,
} from '@heroicons/react/24/outline';
import { Product, Customer, PaymentMethod } from '../../types/core';
import { errorMessage } from '../../utils/errors';
import { tr } from '../../i18n';

// Cart lines only keep product + quantity; prices are always worked out from
// the current product and customer, the same way the main process does.
interface CartLine {
  productId: string;
  quantity: number;
}

interface HeldSale {
  id: string;
  heldAt: string;
  customerId: string | null;
  customerName: string;
  lines: CartLine[];
  discount: number;
}

const HELD_KEY = 'pos.heldSales';
const readHeld = (): HeldSale[] => {
  try {
    return JSON.parse(window.localStorage.getItem(HELD_KEY) || '[]');
  } catch {
    return [];
  }
};
const writeHeld = (sales: HeldSale[]) => {
  try {
    window.localStorage.setItem(HELD_KEY, JSON.stringify(sales));
  } catch {
    /* storage unavailable: held sales just won't survive a restart */
  }
};

const fmt = (n: number) => Math.round(n || 0).toLocaleString();

const priceFor = (product: Product, customer: Customer | null) => {
  if (
    customer &&
    (customer.type === 'FARMER' || customer.type === 'WHOLESALE')
  ) {
    return Math.round(product.wholesalePrice || product.sellingPrice);
  }
  return Math.round(product.sellingPrice);
};

const PAYMENT_OPTIONS: { value: PaymentMethod; label: string; icon: string }[] =
  [
    { value: 'CASH', label: tr("Cash"), icon: '💵' },
    { value: 'BANK_TRANSFER', label: tr("Bank Transfer"), icon: '🏦' },
    { value: 'DIGITAL', label: tr("Mobile Pay"), icon: '📱' },
    { value: 'CREDIT', label: tr("Credit"), icon: '💳' },
  ];

const EnhancedPOSInterface: React.FC<{ onDataChanged: () => void }> = ({
  onDataChanged,
}) => {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(
    null,
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [customerSearchTerm, setCustomerSearchTerm] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showHeldModal, setShowHeldModal] = useState(false);
  const [heldSales, setHeldSales] = useState<HeldSale[]>(readHeld);
  const [taxRate, setTaxRate] = useState(0);
  const [currency, setCurrency] = useState('MMK');
  const [discountInput, setDiscountInput] = useState('');
  const [discountIsPercent, setDiscountIsPercent] = useState(false);
  const [paidInput, setPaidInput] = useState('');
  const [processing, setProcessing] = useState(false);
  const [message, setMessage] = useState<{
    type: 'error' | 'warning';
    text: string;
  } | null>(null);
  const [lastSale, setLastSale] = useState<any | null>(null);
  const [printing, setPrinting] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const loadProducts = async () => {
    try {
      setProducts(await window.api.getProducts());
    } catch (error) {
      console.error('Error fetching products:', error);
      setProducts([]);
    }
  };

  const loadCustomers = async () => {
    try {
      setCustomers(await window.api.getCustomers());
    } catch (error) {
      console.error('Error fetching customers:', error);
      setCustomers([]);
    }
  };

  useEffect(() => {
    loadProducts();
    loadCustomers();
    window.api
      .getAppSettings()
      .then((s: any) => {
        setTaxRate(Number(s?.store?.taxRate) || 0);
        if (s?.store?.currency) setCurrency(s.store.currency);
      })
      .catch(() => {});
    const on = () => setIsOffline(false);
    const off = () => setIsOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    searchRef.current?.focus();
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  // ---------- cart ----------
  const showMessage = (
    text: string,
    type: 'error' | 'warning' = 'warning',
  ) => {
    setMessage({ type, text });
    window.setTimeout(() => setMessage(null), 4000);
  };

  const setQuantity = (productId: string, wanted: number) => {
    const product = productById.get(productId);
    if (!product) return;
    let quantity = wanted;
    if (quantity <= 0) {
      setLines((prev) => prev.filter((l) => l.productId !== productId));
      return;
    }
    if (quantity > product.stock) {
      showMessage(
        tr("Only {0} {1} of \"{2}\" in stock.", { 0: product.stock, 1: product.unit, 2: product.name }),
      );
      quantity = product.stock;
      if (quantity <= 0) return;
    }
    setLines((prev) => {
      const exists = prev.some((l) => l.productId === productId);
      return exists
        ? prev.map((l) => (l.productId === productId ? { ...l, quantity } : l))
        : [...prev, { productId, quantity }];
    });
  };

  const addToCart = (product: Product) => {
    setLastSale(null);
    if (product.stock <= 0) {
      showMessage(tr("\"{0}\" is out of stock.", { 0: product.name }));
      return;
    }
    const current =
      lines.find((l) => l.productId === product.id)?.quantity || 0;
    setQuantity(product.id, current + 1);
  };

  const cartRows = lines
    .map((line) => {
      const product = productById.get(line.productId);
      if (!product) return null;
      const unitPrice = priceFor(product, selectedCustomer);
      return { ...line, product, unitPrice, total: unitPrice * line.quantity };
    })
    .filter(Boolean) as {
    productId: string;
    quantity: number;
    product: Product;
    unitPrice: number;
    total: number;
  }[];

  // ---------- totals ----------
  const subtotal = cartRows.reduce((sum, r) => sum + r.total, 0);
  const discountValue = Math.max(Number(discountInput) || 0, 0);
  const discount = Math.min(
    Math.round(
      discountIsPercent
        ? (subtotal * Math.min(discountValue, 100)) / 100
        : discountValue,
    ),
    subtotal,
  );
  const tax = Math.round(((subtotal - discount) * taxRate) / 100);
  const total = subtotal - discount + tax;

  const defaultPaid = paymentMethod === 'CREDIT' ? 0 : total;
  const enteredPaid =
    paidInput === '' ? defaultPaid : Math.max(Number(paidInput) || 0, 0);
  const paidNow = Math.min(enteredPaid, total);
  const change =
    paymentMethod === 'CASH' ? Math.max(enteredPaid - total, 0) : 0;
  const onCredit = total - paidNow;

  const availableCredit = selectedCustomer
    ? selectedCustomer.creditLimit - selectedCustomer.creditBalance
    : 0;

  let blockReason: string | null = null;
  if (cartRows.length === 0) blockReason = tr("Cart is empty");
  else if (onCredit > 0 && !selectedCustomer)
    blockReason = tr("Select a customer to put part of the sale on credit");
  else if (onCredit > 0 && onCredit > availableCredit)
    blockReason = tr("Insufficient credit (available {0} {1})", { 0: fmt(
      Math.max(availableCredit, 0),
    ), 1: currency });

  const resetSale = () => {
    setLines([]);
    setSelectedCustomer(null);
    setPaymentMethod('CASH');
    setDiscountInput('');
    setDiscountIsPercent(false);
    setPaidInput('');
  };

  // ---------- checkout ----------
  const processPayment = async () => {
    if (blockReason || processing) return;
    setProcessing(true);
    try {
      const sale = await window.api.checkout({
        customerId: selectedCustomer?.id || null,
        items: lines.map((l) => ({
          productId: l.productId,
          quantity: l.quantity,
        })),
        discount,
        paymentMethod,
        paidAmount: paidNow,
      });
      setLastSale({ ...sale, change });
      resetSale();
      await Promise.all([loadProducts(), loadCustomers()]);
      onDataChanged();
      searchRef.current?.focus();
    } catch (error) {
      console.error('Payment failed:', error);
      showMessage(
        errorMessage(error, tr("Payment failed. Please try again.")),
        'error',
      );
      // Stock or credit may have changed elsewhere; refresh what we show.
      loadProducts();
      loadCustomers();
    } finally {
      setProcessing(false);
    }
  };

  const printLastReceipt = async () => {
    if (!lastSale) return;
    setPrinting(true);
    try {
      await window.api.printReceipt(lastSale.id);
    } catch (error) {
      showMessage(errorMessage(error, tr("Printing failed.")), 'error');
    } finally {
      setPrinting(false);
    }
  };

  // ---------- hold / recall ----------
  const holdSale = () => {
    if (!lines.length) return;
    const held: HeldSale = {
      id: `HOLD-${Date.now()}`,
      heldAt: new Date().toISOString(),
      customerId: selectedCustomer?.id || null,
      customerName: selectedCustomer
        ? selectedCustomer.businessName || selectedCustomer.contactPerson
        : tr("Walk-in"),
      lines,
      discount,
    };
    const next = [held, ...heldSales];
    setHeldSales(next);
    writeHeld(next);
    resetSale();
  };

  const recallSale = (held: HeldSale) => {
    if (
      lines.length &&
      !window.confirm(tr("Replace the current cart with this held sale?"))
    )
      return;
    const customer = customers.find((c) => c.id === held.customerId) || null;
    setSelectedCustomer(customer);
    // Drop products that no longer exist; quantities are re-checked at checkout.
    setLines(held.lines.filter((l) => productById.has(l.productId)));
    setDiscountIsPercent(false);
    setDiscountInput(held.discount ? String(held.discount) : '');
    setPaidInput('');
    const next = heldSales.filter((h) => h.id !== held.id);
    setHeldSales(next);
    writeHeld(next);
    setShowHeldModal(false);
  };

  const deleteHeld = (id: string) => {
    const next = heldSales.filter((h) => h.id !== id);
    setHeldSales(next);
    writeHeld(next);
  };

  // ---------- search / barcode ----------
  const filteredProducts = products.filter((product) => {
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      product.name.toLowerCase().includes(term) ||
      product.sku.toLowerCase().includes(term);
    const matchesType = typeFilter === 'all' || product.type === typeFilter;
    return matchesSearch && matchesType && product.active;
  });

  // Barcode scanners type the code and press Enter.
  const handleSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const code = searchTerm.trim().toLowerCase();
    if (!code) return;
    const exact = products.find(
      (p) => p.active && p.sku.toLowerCase() === code,
    );
    const match =
      exact || (filteredProducts.length === 1 ? filteredProducts[0] : null);
    if (match) {
      addToCart(match);
      setSearchTerm('');
    } else {
      showMessage(tr("No product found for \"{0}\".", { 0: searchTerm.trim() }));
    }
  };

  const filteredCustomers = customers.filter((customer) => {
    if (customer.active === false) return false;
    const searchString =
      `${customer.businessName || ''} ${customer.contactPerson} ${customer.phone || ''}`.toLowerCase();
    return searchString.includes(customerSearchTerm.toLowerCase());
  });

  const types = ['all', ...new Set(products.map((p) => p.type))];

  const payLabel = () => {
    if (paymentMethod === 'CASH') return tr("Cash received");
    if (paymentMethod === 'CREDIT') return tr("Paid now (rest on credit)");
    return tr("Amount paid");
  };

  const checkoutLabel = () => {
    if (processing) return tr("Processing...");
    if (onCredit > 0) {
      return paidNow > 0 ? 'Process Partial Payment' : 'Process Credit Sale';
    }
    return 'Process Payment';
  };

  return (
    <div className="flex h-full bg-gray-50">
      {/* Product Selection Area */}
      <div className="flex-1 p-6 overflow-y-auto">
        <div className="mb-6">
          <div className="flex items-center justify-between mb-4">
            <h1 className="text-3xl font-bold text-gray-900">
              {tr("Livestock Farm POS")}
            </h1>
            <div className="flex items-center space-x-4">
              <div
                className={`px-3 py-1 rounded-full text-sm font-medium ${
                  isOffline
                    ? 'bg-red-100 text-red-800'
                    : 'bg-green-100 text-green-800'
                }`}
              >
                {isOffline ? tr("Offline Mode") : tr("Online")}
              </div>
              <button
                type="button"
                onClick={() => setShowHeldModal(true)}
                className="px-3 py-1 rounded-full text-sm font-medium bg-gray-100 text-gray-800 hover:bg-gray-200 flex items-center"
              >
                <ArrowUturnLeftIcon className="w-4 h-4 mr-1" />
                {tr("Held sales (")}{heldSales.length})
              </button>
            </div>
          </div>

          <div className="flex gap-4">
            <div className="flex-1 relative">
              <QrCodeIcon className="w-5 h-5 text-gray-400 absolute left-3 top-2.5" />
              <input
                ref={searchRef}
                type="text"
                placeholder={tr("Search or scan barcode / SKU, then press Enter...")}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={handleSearchKey}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            >
              {types.map((category) => (
                <option key={category} value={category}>
                  {category === 'all'
                    ? tr("All types")
                    : category.replace('_', ' ').toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          {message && (
            <div
              className={`mt-3 p-2 rounded-lg text-sm flex items-center ${
                message.type === 'error'
                  ? 'bg-red-50 border border-red-200 text-red-800'
                  : 'bg-yellow-50 border border-yellow-200 text-yellow-800'
              }`}
            >
              <ExclamationTriangleIcon className="w-4 h-4 mr-2" />
              {message.text}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {filteredProducts.map((product) => {
            const price = priceFor(product, selectedCustomer);
            const isLowStock = product.stock <= product.minimumStock;
            const outOfStock = product.stock <= 0;
            const inCart =
              lines.find((l) => l.productId === product.id)?.quantity || 0;
            let stockClass = 'bg-yellow-100 text-yellow-800';
            if (outOfStock || isLowStock) stockClass = 'bg-red-100 text-red-800';
            else if (product.stock > product.minimumStock * 2)
              stockClass = 'bg-green-100 text-green-800';
            let typeIcon = '📦';
            if (product.type === 'FEED') typeIcon = '🌾';
            else if (product.type === 'MEDICINE') typeIcon = '💊';
            else if (product.type === 'EGGS') typeIcon = '🥚';

            return (
              <div
                key={product.id}
                role="button"
                tabIndex={0}
                onClick={() => addToCart(product)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') addToCart(product);
                }}
                className={`bg-white p-4 rounded-lg shadow transition-shadow border ${
                  outOfStock
                    ? 'opacity-50 cursor-not-allowed'
                    : 'hover:shadow-md cursor-pointer'
                }`}
              >
                <div className="aspect-square bg-gray-200 rounded-lg mb-3 flex items-center justify-center relative">
                  <div className="text-4xl">{typeIcon}</div>
                  {isLowStock && (
                    <div className="absolute top-1 right-1 w-3 h-3 bg-red-500 rounded-full" />
                  )}
                  {product.requiresPrescription && (
                    <div className="absolute top-1 left-1 text-red-500 text-xs">
                      Rx
                    </div>
                  )}
                  {inCart > 0 && (
                    <div className="absolute bottom-1 right-1 bg-blue-600 text-white text-xs rounded-full px-2 py-0.5">
                      {inCart} {tr("in cart")}
                    </div>
                  )}
                </div>

                <h3 className="font-semibold text-gray-900 mb-1 text-sm">
                  {product.name}
                </h3>
                <p className="text-xs text-gray-600 mb-2">{tr("SKU:")} {product.sku}</p>

                <div className="flex items-center justify-between mb-2">
                  <span className="text-lg font-bold text-blue-600">
                    {fmt(price)} {currency}
                  </span>
                  {selectedCustomer &&
                    selectedCustomer.type !== 'REGULAR' &&
                    product.wholesalePrice && (
                      <span className="text-xs text-green-600">
                        {selectedCustomer.type === 'FARMER'
                          ? tr("Farmer")
                          : tr("Wholesale")}{' '}
                        {tr("price")}
                      </span>
                    )}
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className={`px-2 py-1 rounded ${stockClass}`}>
                    {outOfStock
                      ? tr("Out of stock")
                      : tr("Stock: {0} {1}", { 0: product.stock, 1: product.unit })}
                  </span>
                  {product.expiryDate && (
                    <span className="text-gray-500">
                      {tr("Exp:")} {new Date(product.expiryDate).toLocaleDateString()}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Cart and Checkout Area */}
      <div className="w-96 bg-white border-l border-gray-200 p-6 flex flex-col overflow-y-auto">
        {lastSale && (
          <div className="mb-4 p-4 bg-green-50 border border-green-200 rounded-lg">
            <div className="flex items-center text-green-800 font-semibold mb-1">
              <CheckCircleIcon className="w-5 h-5 mr-2" />
              {tr("Sale completed")}
            </div>
            <div className="text-sm text-green-900">
              {tr("Receipt")} {lastSale.receiptNumber}
            </div>
            <div className="text-sm text-green-900">
              {tr("Total")} {fmt(lastSale.total)} {currency}
              {lastSale.balanceAmount > 0 &&
                tr(" • {0} on credit", { 0: fmt(lastSale.balanceAmount) })}
            </div>
            {lastSale.change > 0 && (
              <div className="text-lg font-bold text-green-900 mt-1">
                {tr("Change due:")} {fmt(lastSale.change)} {currency}
              </div>
            )}
            <div className="flex gap-2 mt-3">
              <button
                type="button"
                onClick={printLastReceipt}
                disabled={printing}
                className="flex-1 bg-gray-700 text-white py-2 rounded-lg text-sm hover:bg-gray-800 disabled:bg-gray-400 flex items-center justify-center"
              >
                <PrinterIcon className="w-4 h-4 mr-1" />
                {printing ? tr("Printing...") : tr("Print Receipt")}
              </button>
              <button
                type="button"
                onClick={() => setLastSale(null)}
                className="flex-1 border border-gray-300 py-2 rounded-lg text-sm hover:bg-gray-50"
              >
                {tr("New Sale")}
              </button>
            </div>
          </div>
        )}

        {/* Customer */}
        <div className="mb-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center">
              <UserIcon className="w-5 h-5 text-gray-600 mr-2" />
              <span className="font-medium text-gray-900">{tr("Customer")}</span>
            </div>
            <button
              type="button"
              onClick={() => setShowCustomerModal(true)}
              className="text-blue-600 hover:text-blue-800 text-sm"
            >
              {tr("Select Customer")}
            </button>
          </div>

          {selectedCustomer ? (
            <div className="bg-gray-50 p-3 rounded-lg">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center">
                  {selectedCustomer.type === 'FARMER' ? (
                    <BuildingOfficeIcon className="w-4 h-4 text-green-600 mr-2" />
                  ) : (
                    <UserIcon className="w-4 h-4 text-blue-600 mr-2" />
                  )}
                  <span className="font-medium">
                    {selectedCustomer.businessName ||
                      selectedCustomer.contactPerson}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCustomer(null);
                    if (paymentMethod === 'CREDIT') setPaymentMethod('CASH');
                    setPaidInput('');
                  }}
                  className="text-red-500 hover:text-red-700 text-xs"
                >
                  {tr("Remove")}
                </button>
              </div>
              <div className="text-sm text-gray-600">
                <div className="flex justify-between">
                  <span>{tr("Credit Limit:")}</span>
                  <span>
                    {fmt(selectedCustomer.creditLimit)} {currency}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>{tr("Outstanding:")}</span>
                  <span className="text-red-600">
                    {fmt(selectedCustomer.creditBalance)} {currency}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>{tr("Available Credit:")}</span>
                  <span className="text-green-600">
                    {fmt(Math.max(availableCredit, 0))} {currency}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-gray-100 p-3 rounded-lg text-center text-gray-500">
              {tr("Walk-in Customer")}
            </div>
          )}
        </div>

        {/* Cart */}
        <div className="mb-4">
          <h2 className="text-lg font-semibold mb-3 flex items-center">
            <ShoppingCartIcon className="w-5 h-5 mr-2" />
            {tr("Cart (")}{cartRows.length})
          </h2>
          <div className="space-y-3 max-h-72 overflow-y-auto">
            {cartRows.map((row) => (
              <div key={row.productId} className="bg-gray-50 p-3 rounded-lg">
                <div className="flex justify-between items-start mb-2">
                  <h4 className="font-medium text-gray-900 text-sm">
                    {row.product.name}
                  </h4>
                  <button
                    type="button"
                    onClick={() => setQuantity(row.productId, 0)}
                    className="text-red-500 hover:text-red-700 text-sm"
                  >
                    {tr("Remove")}
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setQuantity(row.productId, row.quantity - 1)
                      }
                      className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center hover:bg-gray-300"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={row.product.stock}
                      value={row.quantity}
                      onChange={(e) =>
                        setQuantity(
                          row.productId,
                          Math.floor(Number(e.target.value) || 0),
                        )
                      }
                      className="w-14 text-center border border-gray-300 rounded"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setQuantity(row.productId, row.quantity + 1)
                      }
                      disabled={row.quantity >= row.product.stock}
                      className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center hover:bg-gray-300 disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>
                  <div className="text-right">
                    <div className="text-sm text-gray-600">
                      {fmt(row.unitPrice)} / {row.product.unit}
                    </div>
                    <div className="font-medium">
                      {fmt(row.total)} {currency}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Discount */}
        <div className="mb-4">
          <label
            htmlFor="pos-discount"
            className="block text-sm font-medium text-gray-900 mb-1"
          >
            {tr("Discount")}
          </label>
          <div className="flex gap-2">
            <input
              id="pos-discount"
              type="number"
              min={0}
              value={discountInput}
              onChange={(e) => setDiscountInput(e.target.value)}
              placeholder="0"
              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg"
            />
            <select
              value={discountIsPercent ? '%' : 'amt'}
              onChange={(e) => setDiscountIsPercent(e.target.value === '%')}
              className="px-2 py-2 border border-gray-300 rounded-lg"
            >
              <option value="amt">{currency}</option>
              <option value="%">%</option>
            </select>
          </div>
        </div>

        {/* Payment */}
        <div className="mb-4">
          <h3 className="font-medium text-gray-900 mb-2">{tr("Payment Method")}</h3>
          <div className="grid grid-cols-2 gap-2 text-sm">
            {PAYMENT_OPTIONS.map((opt) => {
              const disabled = opt.value === 'CREDIT' && !selectedCustomer;
              return (
                <label
                  key={opt.value}
                  className={`flex items-center p-2 border rounded-lg ${
                    disabled ? 'opacity-50' : 'cursor-pointer hover:bg-gray-50'
                  } ${
                    paymentMethod === opt.value
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-gray-200'
                  }`}
                >
                  <input
                    type="radio"
                    value={opt.value}
                    checked={paymentMethod === opt.value}
                    disabled={disabled}
                    onChange={() => {
                      setPaymentMethod(opt.value);
                      setPaidInput('');
                    }}
                    className="mr-2"
                  />
                  <span className="mr-1">{opt.icon}</span>
                  {opt.label}
                </label>
              );
            })}
          </div>

          <label
            htmlFor="pos-paid"
            className="block text-sm text-gray-700 mt-3 mb-1"
          >
            {payLabel()}
          </label>
          <input
            id="pos-paid"
            type="number"
            min={0}
            value={paidInput === '' ? String(defaultPaid) : paidInput}
            onChange={(e) => setPaidInput(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg"
          />
          {onCredit > 0 && cartRows.length > 0 && (
            <div className="text-xs text-gray-600 mt-1">
              {fmt(onCredit)} {currency} {tr("will be added to the customer's balance")}
              {selectedCustomer &&
                tr(" (due {0})", { 0: new Date(
                  Date.now() + selectedCustomer.paymentTerms * 86400000,
                ).toLocaleDateString() })}
              .
            </div>
          )}
          {blockReason && cartRows.length > 0 && (
            <div className="mt-2 p-2 bg-red-50 border border-red-200 rounded-lg flex items-center">
              <ExclamationTriangleIcon className="w-4 h-4 text-red-600 mr-2" />
              <span className="text-red-800 text-sm">{blockReason}</span>
            </div>
          )}
        </div>

        {/* Totals */}
        <div className="border-t border-gray-200 pt-4 mb-4 space-y-1">
          <div className="flex justify-between">
            <span>{tr("Subtotal:")}</span>
            <span>
              {fmt(subtotal)} {currency}
            </span>
          </div>
          {discount > 0 && (
            <div className="flex justify-between text-green-700">
              <span>{tr("Discount:")}</span>
              <span>
                -{fmt(discount)} {currency}
              </span>
            </div>
          )}
          {taxRate > 0 && (
            <div className="flex justify-between">
              <span>{tr("Tax (")}{taxRate}%):</span>
              <span>
                {fmt(tax)} {currency}
              </span>
            </div>
          )}
          <div className="flex justify-between text-lg font-bold">
            <span>{tr("Total:")}</span>
            <span>
              {fmt(total)} {currency}
            </span>
          </div>
          {change > 0 && (
            <div className="flex justify-between text-blue-700 font-medium">
              <span>{tr("Change:")}</span>
              <span>
                {fmt(change)} {currency}
              </span>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="space-y-3">
          <button
            type="button"
            onClick={processPayment}
            disabled={!!blockReason || processing}
            className="w-full bg-blue-600 text-white py-3 rounded-lg font-medium hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed flex items-center justify-center"
          >
            {onCredit > 0 ? (
              <CreditCardIcon className="w-5 h-5 mr-2" />
            ) : (
              <CurrencyDollarIcon className="w-5 h-5 mr-2" />
            )}
            {checkoutLabel()}
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={holdSale}
              disabled={cartRows.length === 0}
              className="flex-1 bg-yellow-500 text-white py-2 rounded-lg font-medium hover:bg-yellow-600 disabled:bg-gray-300 disabled:cursor-not-allowed flex items-center justify-center"
            >
              <PauseIcon className="w-4 h-4 mr-1" />
              {tr("Hold")}
            </button>
            <button
              type="button"
              onClick={resetSale}
              disabled={cartRows.length === 0}
              className="flex-1 bg-red-600 text-white py-2 rounded-lg font-medium hover:bg-red-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
            >
              {tr("Clear Cart")}
            </button>
          </div>
        </div>
      </div>

      {/* Held sales modal */}
      {showHeldModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-20 mx-auto p-5 border w-[600px] shadow-lg rounded-md bg-white">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-medium text-gray-900">{tr("Held sales")}</h3>
              <button
                type="button"
                onClick={() => setShowHeldModal(false)}
                className="text-gray-400 hover:text-gray-600 text-2xl"
              >
                ×
              </button>
            </div>
            {heldSales.length === 0 ? (
              <div className="text-center text-gray-500 py-8">
                {tr("No held sales.")}
              </div>
            ) : (
              <div className="max-h-96 overflow-y-auto space-y-2">
                {heldSales.map((h) => (
                  <div
                    key={h.id}
                    className="p-3 border border-gray-200 rounded-lg flex items-center justify-between"
                  >
                    <div>
                      <div className="font-medium">{h.customerName}</div>
                      <div className="text-sm text-gray-600">
                        {h.lines.reduce((s, l) => s + l.quantity, 0)} {tr("items •")}{' '}
                        {new Date(h.heldAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => recallSale(h)}
                        className="px-3 py-1 bg-blue-600 text-white rounded text-sm hover:bg-blue-700"
                      >
                        {tr("Recall")}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteHeld(h.id)}
                        className="px-3 py-1 border border-red-300 text-red-600 rounded text-sm hover:bg-red-50"
                      >
                        {tr("Delete")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Customer Selection Modal */}
      {showCustomerModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-20 mx-auto p-5 border w-[600px] shadow-lg rounded-md bg-white">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-medium text-gray-900">
                {tr("Select Customer")}
              </h3>
              <button
                type="button"
                onClick={() => setShowCustomerModal(false)}
                className="text-gray-400 hover:text-gray-600 text-2xl"
              >
                ×
              </button>
            </div>
            <div className="mb-4">
              <input
                type="text"
                placeholder={tr("Search customers...")}
                value={customerSearchTerm}
                onChange={(e) => setCustomerSearchTerm(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="max-h-96 overflow-y-auto space-y-2">
              {filteredCustomers.map((customer) => {
                let icon = '👤';
                if (customer.type === 'FARMER') icon = '🚜';
                else if (customer.type === 'WHOLESALE') icon = '🏪';
                return (
                  <div
                    key={customer.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedCustomer(customer);
                      setShowCustomerModal(false);
                      setCustomerSearchTerm('');
                      setPaidInput('');
                    }}
                    onKeyDown={() => {}}
                    className="p-4 border border-gray-200 rounded-lg hover:bg-gray-50 cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center">
                        <div className="mr-3">{icon}</div>
                        <div>
                          <div className="font-medium">
                            {customer.businessName || customer.contactPerson}
                          </div>
                          <div className="text-sm text-gray-600">
                            {customer.phone} • {customer.type.toUpperCase()}
                          </div>
                        </div>
                      </div>
                      <div className="text-right text-sm">
                        <div className="text-gray-600">
                          {tr("Credit:")} {fmt(customer.creditLimit)} {currency}
                        </div>
                        <div
                          className={
                            customer.creditBalance > 0
                              ? 'text-red-600'
                              : 'text-green-600'
                          }
                        >
                          {tr("Balance:")} {fmt(customer.creditBalance)} {currency}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end mt-4">
              <button
                type="button"
                onClick={() => setShowCustomerModal(false)}
                className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
              >
                {tr("Cancel")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default EnhancedPOSInterface;
