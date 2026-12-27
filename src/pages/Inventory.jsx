import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Avatar, Box, Button, Card, CardContent, Chip, Divider, MenuItem,
  Stack, Tab, Tabs, TextField, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import InventoryOutlined from '@mui/icons-material/Inventory2Outlined';
import WarningAmberOutlined from '@mui/icons-material/WarningAmberOutlined';
import EventBusyOutlined from '@mui/icons-material/EventBusyOutlined';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import ShoppingCartOutlined from '@mui/icons-material/ShoppingCartOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import SwapVertOutlined from '@mui/icons-material/SwapVertOutlined';
import { useApp } from '../context.jsx';
import {
  Detail, Empty, FormDialog, Grid, PageHeader, SearchField, Section, StatCard,
} from '../components/common.jsx';
import {
  EntityForm, LoadMore, Missing, dateError, pageSx, positiveAmount, twoCols, useLimit,
} from '../components/finance/shared.jsx';
import { PAYMENT_METHODS, PRODUCT_TYPES } from '../lib/constants.js';
import {
  adjustStock, createPurchaseExpense, deleteProduct, findById, isExpired, isLowStock,
  productName, saveProduct, usageInUnits,
} from '../lib/domain.js';
import { diffDays, downloadText, num, round, sum, today, toDate } from '../lib/utils.js';

const BRANDS = ["L'Oréal", 'Redken', 'Wella', 'Schwarzkopf', 'Olaplex', 'Dermalogica', 'MAC'];
const UNITS = [
  { value: 'g', label: 'Grams (g)' },
  { value: 'ml', label: 'Milliliters (ml)' },
  { value: 'unit', label: 'Pieces (unit)' },
];

const qty = (n) => String(round(n, 4));
const normalize = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/['’]/g, '');

function suggestedOrder(p) {
  const minimum = num(p.minStock);
  const target = Math.max(minimum * 2, minimum + 1);
  return Math.max(1, Math.ceil(round(target - num(p.quantity), 4)));
}

function expiringSoon(p) {
  if (!p.expiryDate || isExpired(p)) return false;
  return diffDays(p.expiryDate, today()) <= 30;
}

function ProductImage({ product, size = 60 }) {
  return (
    <Avatar
      variant="rounded"
      src={product.photo || undefined}
      alt={productName(product)}
      sx={{ width: size, height: size, bgcolor: 'soft.main', color: 'primary.main', borderRadius: '12px', flexShrink: 0 }}
    >
      <InventoryOutlined />
    </Avatar>
  );
}

function ProductStatus({ product }) {
  return (
    <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap">
      {isLowStock(product) && (
        <Chip size="small" color="warning" variant="outlined" label={num(product.quantity) <= 0 ? 'Out of stock' : 'Low stock'} />
      )}
      {isExpired(product) && <Chip size="small" color="error" variant="outlined" label="Expired" />}
      {expiringSoon(product) && <Chip size="small" color="warning" variant="outlined" label="Expires soon" />}
      {!isLowStock(product) && !isExpired(product) && !expiringSoon(product) && (
        <Chip size="small" color="success" variant="outlined" label="In stock" />
      )}
    </Stack>
  );
}

function useDeleteProduct() {
  const app = useApp();
  return async (product, onClose) => {
    const result = await app.remove((tx) => deleteProduct(tx, product.id), {
      title: 'Delete product?',
      message: `${productName(product)} and its stock history will be deleted. Existing purchase expenses will be kept.`,
      success: 'Product deleted',
    });
    if (result !== false) {
      if (onClose) onClose();
      app.closeAll();
    }
  };
}

export function ProductForm({ id, onClose }) {
  const app = useApp();
  const { data } = app;
  const product = id ? findById(data.products, id) : null;
  const removeProduct = useDeleteProduct();
  const [initial] = useState(() => product ? {
    ...product,
    line: product.line || '',
    shade: product.shade || '',
    unit: product.unit || 'g',
    supplier: product.supplier || '',
    purchaseDate: product.purchaseDate || '',
    expiryDate: product.expiryDate || '',
    photo: product.photo || '',
    logExpense: false,
    purchaseMethod: 'Card',
    purchaseReceipt: '',
  } : {
    brand: '', line: '', type: 'Hair Color Tube', shade: '',
    size: 50, unit: 'g', quantity: 0, cost: 0, minStock: 1,
    supplier: '', purchaseDate: today(), expiryDate: '', photo: '',
    logExpense: false, purchaseMethod: 'Card', purchaseReceipt: '',
  });

  if (id && !product) return <Missing title="Product unavailable" onClose={onClose} />;

  const purchasedQuantity = (v) => round(num(v.quantity) - (id ? num(initial.quantity) : 0), 4);
  const canPurchase = (v) => purchasedQuantity(v) > 0;
  const brands = [...new Set([...BRANDS, ...data.products.map((p) => p.brand).filter(Boolean)])];
  const suppliers = [...new Set(data.products.map((p) => p.supplier).filter(Boolean))];

  const fields = (v) => [
    { name: 'brand', label: 'Brand', required: true, list: 'sane-product-brands', placeholder: "L'Oréal, Redken, Wella…" },
    { name: 'line', label: 'Product line', placeholder: 'Majirel, Shades EQ…' },
    { name: 'type', label: 'Product type', type: 'select', options: PRODUCT_TYPES, required: true },
    { name: 'shade', label: 'Shade / number', placeholder: '6.6, 07NB…' },
    {
      name: 'size', label: 'Size per unit', type: 'number', required: true, min: 0.0001,
      validate: (value) => Number(value) > 0 ? '' : 'Enter a size greater than zero.',
    },
    { name: 'unit', label: 'Size unit', type: 'select', options: UNITS, required: true },
    {
      name: 'quantity', label: 'Quantity in stock', type: 'number', required: true, min: 0,
      helper: 'Number of units. Use decimals for partial amounts, such as 0.5 for half a tube.',
    },
    {
      name: 'minStock', label: 'Minimum stock level', type: 'number', required: true, min: 0,
      helper: 'An alert appears when stock reaches this level.',
    },
    { name: 'cost', label: 'Cost price per unit', type: 'number', required: true, min: 0, step: '0.01' },
    { name: 'supplier', label: 'Supplier', list: 'sane-product-suppliers' },
    { name: 'purchaseDate', label: 'Purchase date', type: 'date', validate: dateError },
    {
      name: 'expiryDate', label: 'Expiry date', type: 'date',
      validate: (value, values) => dateError(value) || (
        values.purchaseDate && value < values.purchaseDate ? 'Expiry date cannot be before the purchase date.' : ''
      ),
    },
    { name: 'photo', label: 'Product photo (optional)', type: 'image' },
    canPurchase(v) && {
      name: 'logExpense', type: 'switch', full: true,
      label: `Log purchase as an expense (${app.money(round(purchasedQuantity(v) * num(v.cost)))})`,
    },
    {
      name: 'purchaseMethod', label: 'Purchase payment method', type: 'select',
      options: PAYMENT_METHODS, required: true,
      show: (values) => canPurchase(values) && values.logExpense,
    },
    {
      name: 'purchaseReceipt', label: 'Purchase receipt (optional)', type: 'image',
      show: (values) => canPurchase(values) && values.logExpense,
    },
  ];

  return (
    <>
      <datalist id="sane-product-brands">{brands.map((b) => <option key={b} value={b} />)}</datalist>
      <datalist id="sane-product-suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
      <EntityForm
        title={id ? 'Edit product' : 'Add product'}
        initial={initial}
        fields={fields}
        onClose={onClose}
        maxWidth="md"
        onDelete={id ? () => removeProduct(product) : undefined}
        onSave={async (values) => {
          const { logExpense, purchaseMethod, purchaseReceipt, ...clean } = values;
          await app.run((tx) => {
            const current = id ? tx.get('products', id) : null;
            if (id && !current) throw new Error('This product no longer exists.');
            const quantityChanged = !current || round(clean.quantity, 4) !== round(initial.quantity, 4);
            const quantity = quantityChanged ? round(clean.quantity, 4) : num(current.quantity);
            const added = round(quantity - (current ? num(current.quantity) : 0), 4);
            let purchase = null;
            if (logExpense && canPurchase(values)) {
              const amount = round(added * round(clean.cost));
              if (added <= 0) throw new Error('Enter a quantity greater than the current stock to log a purchase.');
              if (amount <= 0) throw new Error('Enter a cost greater than zero to log this purchase as an expense.');
              purchase = {
                logExpense: true, amount, quantity: added,
                date: clean.purchaseDate || today(),
                method: purchaseMethod || 'Card',
                receipt: purchaseReceipt || '',
              };
            }
            return saveProduct(tx, {
              ...(current || {}),
              ...clean,
              brand: clean.brand.trim(),
              line: String(clean.line || '').trim(),
              shade: String(clean.shade || '').trim(),
              supplier: String(clean.supplier || '').trim(),
              size: num(clean.size),
              quantity,
              cost: round(clean.cost),
              minStock: num(clean.minStock),
            }, purchase);
          }, {
            message: id ? 'Product updated' : 'Product added',
            throwError: true,
          });
          onClose();
        }}
      >
        {id && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            To record usage, damage, returns, or a restock, use Adjust stock. Previously logged expenses remain in Finances and can be edited there.
          </Typography>
        )}
      </EntityForm>
    </>
  );
}

const REASONS = [
  { value: 'Used', label: 'Used' },
  { value: 'Damaged', label: 'Damaged' },
  { value: 'Returned', label: 'Returned' },
  { value: 'Purchase', label: 'Purchased / restocked' },
  { value: 'Correction', label: 'Inventory correction' },
  { value: 'Other', label: 'Other' },
];

export function StockAdjust({ id, onClose, reason: initialReason, amount: initialAmount }) {
  const app = useApp();
  const product = findById(app.data.products, id);
  const [initial] = useState(() => ({
    direction: initialReason === 'Purchase' || initialReason === 'Returned' ? 'add' : 'remove',
    amount: initialAmount || '',
    unit: 'unit',
    reason: initialReason || 'Used',
    note: '',
    cost: product ? num(product.cost) : 0,
    purchaseDate: today(),
    logExpense: false,
    purchaseMethod: 'Card',
    purchaseReceipt: '',
  }));

  if (!product) return <Missing title="Product unavailable" onClose={onClose} />;

  const units = (v) => usageInUnits(product, v.amount, v.unit);
  const isPurchase = (v) => v.reason === 'Purchase' && v.direction === 'add';

  const fields = (v) => [
    {
      name: 'direction', label: 'Adjustment', type: 'select', required: true,
      options: [
        { value: 'add', label: 'Add stock (+)' },
        { value: 'remove', label: 'Remove stock (−)' },
      ],
    },
    {
      name: 'reason', label: 'Reason', type: 'custom',
      render: (v, set) => (
        <TextField
          select required label="Reason" value={v.reason}
          onChange={(e) => {
            const next = e.target.value;
            set('reason', next);
            if (['Returned', 'Purchase'].includes(next)) set('direction', 'add');
            else if (['Used', 'Damaged'].includes(next)) set('direction', 'remove');
          }}
        >
          {REASONS.map((r) => <MenuItem key={r.value} value={r.value}>{r.label}</MenuItem>)}
        </TextField>
      ),
    },
    {
      name: 'amount', label: 'Amount', type: 'number', required: true, min: 0.0001,
      validate: (value, values) => {
        const change = units(values);
        if (change <= 0) return 'Enter an amount greater than zero.';
        if (values.direction === 'remove' && change > num(product.quantity) + 0.00001) {
          return `Only ${qty(product.quantity)} units are available.`;
        }
        return '';
      },
    },
    {
      name: 'unit', label: 'Measure in', type: 'select', required: true,
      options: [
        { value: 'unit', label: 'Product units' },
        ...(product.unit && product.unit !== 'unit'
          ? [{ value: product.unit, label: product.unit === 'g' ? 'Grams (g)' : 'Milliliters (ml)' }]
          : []),
      ],
    },
    {
      name: 'note', label: 'Notes', type: 'multiline', required: v.reason === 'Other',
      placeholder: 'Add details about this adjustment',
    },
    isPurchase(v) && {
      name: 'cost', label: 'Cost price per unit', type: 'number', required: true, min: 0, step: '0.01',
    },
    isPurchase(v) && {
      name: 'purchaseDate', label: 'Purchase date', type: 'date', required: true, validate: dateError,
    },
    isPurchase(v) && {
      name: 'logExpense', type: 'switch', full: true,
      label: `Log purchase as an expense (${app.money(round(units(v) * num(v.cost)))})`,
    },
    {
      name: 'purchaseMethod', label: 'Purchase payment method', type: 'select',
      options: PAYMENT_METHODS, required: true,
      show: (values) => isPurchase(values) && values.logExpense,
    },
    {
      name: 'purchaseReceipt', label: 'Purchase receipt (optional)', type: 'image',
      show: (values) => isPurchase(values) && values.logExpense,
    },
  ];

  return (
    <EntityForm
      title="Adjust stock"
      initial={initial}
      fields={fields}
      onClose={onClose}
      submitLabel="Save adjustment"
      onSave={async (v) => {
        await app.run((tx) => {
          const current = tx.get('products', id);
          if (!current) throw new Error('This product no longer exists.');
          const amount = usageInUnits(current, v.amount, v.unit);
          if (amount <= 0) throw new Error('Enter an amount greater than zero.');
          const delta = v.direction === 'add' ? amount : -amount;
          if (isPurchase(v) && v.logExpense) {
            const error = positiveAmount(round(amount * round(v.cost)));
            if (error) throw new Error('Enter a cost greater than zero to log this purchase as an expense.');
          }
          adjustStock(tx, id, delta, v.reason, String(v.note || '').trim());
          if (isPurchase(v)) {
            const updated = tx.update('products', id, {
              cost: round(v.cost),
              purchaseDate: v.purchaseDate || today(),
            });
            if (v.logExpense) {
              createPurchaseExpense(tx, updated, {
                amount: round(amount * round(v.cost)),
                quantity: amount,
                date: v.purchaseDate || today(),
                method: v.purchaseMethod || 'Card',
                receipt: v.purchaseReceipt || '',
              });
            }
          }
          return true;
        }, { message: 'Stock adjusted', throwError: true, undo: true });
        onClose();
      }}
    >
      {(v, setValues) => {
        const change = units(v) * (v.direction === 'remove' ? -1 : 1);
        const balance = round(num(product.quantity) + change, 4);
        return (
          <Stack spacing={1.5} sx={{ mt: 2 }}>
            <Box sx={{ p: 2, bgcolor: 'soft.main', borderRadius: '12px' }}>
              <Typography fontWeight={600}>{productName(product)}</Typography>
              <Typography variant="body2" sx={{ mt: 0.5 }}>
                Current stock: {qty(product.quantity)} units · After adjustment: {qty(balance)} units
              </Typography>
              {product.unit !== 'unit' && (
                <Typography variant="caption" color="text.secondary">
                  1 unit = {product.size} {product.unit}
                </Typography>
              )}
            </Box>
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              {REASONS.slice(0, 4).map((r) => (
                <Chip
                  key={r.value}
                  label={r.label}
                  color={v.reason === r.value ? 'primary' : 'default'}
                  variant={v.reason === r.value ? 'filled' : 'outlined'}
                  onClick={() => setValues((prev) => ({
                    ...prev,
                    reason: r.value,
                    direction: ['Returned', 'Purchase'].includes(r.value) ? 'add' : 'remove',
                  }))}
                  sx={{ minHeight: 38 }}
                />
              ))}
            </Stack>
            {balance < 0 && <Alert severity="error">There is not enough stock for this adjustment.</Alert>}
          </Stack>
        );
      }}
    </EntityForm>
  );
}

function MovementList({ movements, showProduct = false }) {
  const app = useApp();
  const [limit, more] = useLimit(movements.length && showProduct ? 'all' : 'product', 20);
  if (!movements.length) {
    return <Empty title="No stock movements yet" description="Purchases, service usage, and adjustments will appear here." />;
  }
  return (
    <>
      <Stack divider={<Divider flexItem />}>
        {movements.slice(0, limit).map((m) => {
          const p = findById(app.data.products, m.productId);
          const d = new Date(m.date);
          const valid = !Number.isNaN(d.getTime());
          const time = valid ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '';
          const record = m.recordId && findById(app.data.service_records, m.recordId);
          return (
            <Stack key={m.id} direction="row" justifyContent="space-between" spacing={2} sx={{ py: 1.5 }}>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" fontWeight={600}>
                  {showProduct ? `${productName(p)} · ` : ''}{m.reason || 'Adjustment'}
                </Typography>
                <Typography variant="caption" color="text.secondary" component="div">
                  {app.date(m.date)}{time ? ` · ${app.time(time)}` : ''}
                </Typography>
                {m.note && <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{m.note}</Typography>}
                {record && (
                  <Button size="small" sx={{ px: 0 }} onClick={() => app.open('recordView', { id: record.id })}>
                    View service record
                  </Button>
                )}
              </Box>
              <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
                <Typography fontWeight={600} color={num(m.change) < 0 ? 'error.main' : 'success.main'}>
                  {num(m.change) > 0 ? '+' : ''}{qty(m.change)}
                </Typography>
                <Typography variant="caption" color="text.secondary">Balance: {qty(m.balance)}</Typography>
              </Box>
            </Stack>
          );
        })}
      </Stack>
      <LoadMore shown={limit} total={movements.length} onClick={more} />
    </>
  );
}

function sortedMovements(list) {
  return list.map((m, index) => ({ m, index }))
    .sort((a, b) => (toDate(b.m.date) - toDate(a.m.date)) || b.index - a.index)
    .map((x) => x.m);
}

export function ProductView({ id, onClose }) {
  const app = useApp();
  const product = findById(app.data.products, id);
  const removeProduct = useDeleteProduct();
  if (!product) return <Missing title="Product unavailable" onClose={onClose} />;
  const movements = sortedMovements(app.data.stock_movements.filter((m) => m.productId === id));

  return (
    <FormDialog
      title={productName(product)}
      onClose={onClose}
      hideSubmit
      maxWidth="md"
      deleteAction={<Button color="error" startIcon={<DeleteOutlined />} onClick={() => removeProduct(product)}>Delete</Button>}
      extraActions={(
        <>
          <Button startIcon={<EditOutlined />} onClick={() => app.open('productForm', { id })}>Edit</Button>
          <Button variant="contained" startIcon={<SwapVertOutlined />} onClick={() => app.open('stockAdjust', { id })}>Adjust stock</Button>
        </>
      )}
    >
      <Stack spacing={3}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ xs: 'flex-start', sm: 'center' }}>
          {product.photo ? (
            <Box component="img" src={product.photo} alt={productName(product)} sx={{ width: { xs: '100%', sm: 140 }, height: 140, objectFit: 'contain', borderRadius: '12px', bgcolor: 'soft.main' }} />
          ) : <ProductImage product={product} size={80} />}
          <Box>
            <Typography variant="h4">{qty(product.quantity)} <Typography component="span" variant="body1" color="text.secondary">units in stock</Typography></Typography>
            {product.unit !== 'unit' && (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                {round(num(product.quantity) * num(product.size), 2)} {product.unit} remaining
              </Typography>
            )}
            <ProductStatus product={product} />
          </Box>
        </Stack>
        {isExpired(product) && <Alert severity="error">This product expired on {app.date(product.expiryDate)}. Remove it from use or record it as damaged.</Alert>}
        <Grid columns={{ xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(3, minmax(0, 1fr))' }}>
          <Detail label="Brand">{product.brand}</Detail>
          <Detail label="Product line">{product.line}</Detail>
          <Detail label="Product type">{product.type}</Detail>
          <Detail label="Shade / number">{product.shade}</Detail>
          <Detail label="Size">{product.size} {product.unit}</Detail>
          <Detail label="Minimum stock">{qty(product.minStock)} units</Detail>
          <Detail label="Cost per unit">{app.money(product.cost)}</Detail>
          <Detail label="Stock value">{app.money(num(product.quantity) * num(product.cost))}</Detail>
          <Detail label="Supplier">{product.supplier}</Detail>
          <Detail label="Purchase date">{app.date(product.purchaseDate)}</Detail>
          <Detail label="Expiry date">{app.date(product.expiryDate)}</Detail>
        </Grid>
        <Box>
          <Typography variant="h6">Stock movement history</Typography>
          <MovementList movements={movements} />
        </Box>
      </Stack>
    </FormDialog>
  );
}

function ShoppingList({ products }) {
  const app = useApp();
  const groups = useMemo(() => {
    const map = new Map();
    products.forEach((p) => {
      const supplier = p.supplier || 'No supplier specified';
      if (!map.has(supplier)) map.set(supplier, []);
      map.get(supplier).push(p);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [products]);
  const estimated = sum(products, (p) => suggestedOrder(p) * num(p.cost));

  const text = () => [
    `${app.settings.businessName || 'Sané Beauty'} — Shopping list`,
    app.date(today()),
    ...groups.flatMap(([supplier, items]) => [
      '',
      supplier,
      ...items.map((p) => `- ${productName(p)} (${p.type}, ${p.size} ${p.unit}): ${suggestedOrder(p)} units`),
    ]),
    '',
    `Estimated cost: ${app.money(estimated)}`,
  ].join('\n');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      app.notify('Shopping list copied');
    } catch {
      app.notify('Could not copy the shopping list. Use Download to save it.', 'error');
    }
  };

  if (!products.length) {
    return <Section><Empty title="Your shopping list is empty" description="Products appear here automatically when they reach their minimum stock level." icon={<ShoppingCartOutlined />} /></Section>;
  }

  return (
    <Stack spacing={2}>
      <Section title="Shopping list" subtitle="Automatically generated from low-stock products. Suggested quantities bring each product above its minimum level.">
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'stretch', sm: 'center' }} spacing={2}>
          <Typography>
            {products.length} {products.length === 1 ? 'product' : 'products'} · Estimated cost <strong>{app.money(estimated)}</strong>
          </Typography>
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" onClick={copy}>Copy list</Button>
            <Button variant="outlined" onClick={() => downloadText(text(), `Sane-Beauty-shopping-list-${today()}.txt`)}>Download</Button>
          </Stack>
        </Stack>
      </Section>
      {groups.map(([supplier, items]) => (
        <Section key={supplier} title={supplier} subtitle={`Estimated cost: ${app.money(sum(items, (p) => suggestedOrder(p) * num(p.cost)))}`}>
          <Stack divider={<Divider flexItem />}>
            {items.map((p) => (
              <Stack key={p.id} direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'stretch', sm: 'center' }} spacing={1.5} sx={{ py: 1.5 }}>
                <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                  <ProductImage product={p} size={48} />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      component="button" type="button"
                      onClick={() => app.open('productView', { id: p.id })}
                      sx={{ border: 0, p: 0, bgcolor: 'transparent', color: 'text.primary', font: 'inherit', fontWeight: 600, cursor: 'pointer', textAlign: 'left', overflowWrap: 'anywhere' }}
                    >
                      {productName(p)}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {qty(p.quantity)} in stock · Minimum {qty(p.minStock)}
                    </Typography>
                    <Typography variant="body2">
                      Buy {suggestedOrder(p)} · {app.money(suggestedOrder(p) * num(p.cost))}
                    </Typography>
                  </Box>
                </Stack>
                <Button
                  variant="outlined"
                  onClick={() => app.open('stockAdjust', { id: p.id, reason: 'Purchase', amount: suggestedOrder(p) })}
                >
                  Restock
                </Button>
              </Stack>
            ))}
          </Stack>
        </Section>
      ))}
    </Stack>
  );
}

export default function Inventory() {
  const app = useApp();
  const { data, params } = app;
  const initialFilter = ['low', 'expired'].includes(params?.filter) ? params.filter : 'all';
  const [filter, setFilter] = useState(initialFilter);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [brand, setBrand] = useState('');
  const [sort, setSort] = useState('name');
  const [tab, setTab] = useState('products');

  useEffect(() => {
    setFilter(['low', 'expired'].includes(params?.filter) ? params.filter : 'all');
    if (params?.filter) setTab('products');
  }, [params?.filter]);

  const products = data.products;
  const low = products.filter(isLowStock);
  const expired = products.filter(isExpired);
  const value = sum(products, (p) => num(p.quantity) * num(p.cost));
  const brands = [...new Set(products.map((p) => p.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b));

  const filtered = useMemo(() => {
    const terms = normalize(search).trim().split(/\s+/).filter(Boolean);
    const list = products.filter((p) => {
      if (filter === 'low' && !isLowStock(p)) return false;
      if (filter === 'expired' && !isExpired(p)) return false;
      if (filter === 'expiring' && !expiringSoon(p)) return false;
      if (type && p.type !== type) return false;
      if (brand && p.brand !== brand) return false;
      const haystack = normalize([p.brand, p.line, p.shade, p.type, p.supplier].join(' '));
      return terms.every((term) => haystack.includes(term));
    });
    return [...list].sort((a, b) => {
      if (sort === 'quantity') return num(a.quantity) - num(b.quantity);
      if (sort === 'expiry') return (a.expiryDate || '9999').localeCompare(b.expiryDate || '9999');
      if (sort === 'value') return num(b.quantity) * num(b.cost) - num(a.quantity) * num(a.cost);
      return productName(a).localeCompare(productName(b));
    });
  }, [products, search, filter, type, brand, sort]);

  const [limit, more] = useLimit(JSON.stringify([search, filter, type, brand, sort]));
  const removeProduct = useDeleteProduct();

  const changeFilter = (next) => {
    setFilter(next);
    setTab('products');
  };

  return (
    <Box sx={pageSx}>
      <PageHeader
        title="Inventory"
        subtitle="Manage professional products, stock levels, and restocking."
        actions={<Button variant="contained" startIcon={<AddIcon />} onClick={() => app.open('productForm')}>Add product</Button>}
      />
      <Stack spacing={2.5}>
        <Grid columns={twoCols}>
          <StatCard label="Inventory value" value={app.money(value)} icon={<PaymentsOutlined />} hint="At cost price" />
          <StatCard label="Products" value={products.length} icon={<InventoryOutlined />} onClick={() => changeFilter('all')} />
          <StatCard label="Low stock" value={low.length} icon={<WarningAmberOutlined />} color={low.length ? 'warning.main' : 'primary.main'} onClick={() => changeFilter('low')} />
          <StatCard label="Expired" value={expired.length} icon={<EventBusyOutlined />} color={expired.length ? 'error.main' : 'primary.main'} onClick={() => changeFilter('expired')} />
        </Grid>

        <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto" aria-label="Inventory sections">
          <Tab value="products" label="Products" />
          <Tab value="shopping" label={`Shopping list (${low.length})`} />
          <Tab value="history" label="Stock history" />
        </Tabs>

        {tab === 'products' && (
          <>
            <Section>
              <Stack spacing={2}>
                <SearchField value={search} onChange={setSearch} placeholder="Search by brand, shade, or product type…" />
                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                  {[
                    ['all', `All (${products.length})`],
                    ['low', `Low stock (${low.length})`],
                    ['expired', `Expired (${expired.length})`],
                    ['expiring', `Expiring within 30 days (${products.filter(expiringSoon).length})`],
                  ].map(([key, label]) => (
                    <Chip
                      key={key} label={label}
                      color={filter === key ? 'primary' : 'default'}
                      variant={filter === key ? 'filled' : 'outlined'}
                      aria-pressed={filter === key}
                      onClick={() => setFilter(key)}
                    />
                  ))}
                </Stack>
                <Grid columns={3}>
                  <TextField select label="Product type" value={type} onChange={(e) => setType(e.target.value)}>
                    <MenuItem value="">All types</MenuItem>
                    {PRODUCT_TYPES.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
                  </TextField>
                  <TextField select label="Brand" value={brand} onChange={(e) => setBrand(e.target.value)}>
                    <MenuItem value="">All brands</MenuItem>
                    {brands.map((b) => <MenuItem key={b} value={b}>{b}</MenuItem>)}
                  </TextField>
                  <TextField select label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
                    <MenuItem value="name">Name</MenuItem>
                    <MenuItem value="quantity">Lowest quantity</MenuItem>
                    <MenuItem value="expiry">Expiry date</MenuItem>
                    <MenuItem value="value">Highest value</MenuItem>
                  </TextField>
                </Grid>
              </Stack>
            </Section>

            {!filtered.length ? (
              <Section>
                <Empty
                  title={products.length ? 'No matching products' : 'Add your first product'}
                  description={products.length ? 'Try a different search or change the filters.' : 'Keep track of colors, treatments, supplies, and tools.'}
                  icon={<InventoryOutlined />}
                  action={products.length ? (
                    <Button variant="outlined" onClick={() => { setSearch(''); setFilter('all'); setType(''); setBrand(''); }}>Clear filters</Button>
                  ) : (
                    <Button variant="contained" onClick={() => app.open('productForm')}>Add product</Button>
                  )}
                />
              </Section>
            ) : (
              <Grid columns={{ xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' }}>
                {filtered.slice(0, limit).map((p) => (
                  <Card key={p.id} sx={{ minWidth: 0 }}>
                    <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                      <Box
                        component="button" type="button"
                        onClick={() => app.open('productView', { id: p.id })}
                        sx={{ display: 'flex', gap: 1.5, width: '100%', border: 0, p: 0, bgcolor: 'transparent', color: 'inherit', textAlign: 'left', cursor: 'pointer', alignItems: 'center' }}
                      >
                        <ProductImage product={p} />
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <Typography variant="caption" color="text.secondary">{p.brand}</Typography>
                          <Typography fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>
                            {[p.line, p.shade].filter(Boolean).join(' · ') || p.type}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">{p.type} · {p.size} {p.unit}</Typography>
                        </Box>
                      </Box>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} sx={{ my: 2 }}>
                        <Box>
                          <Typography sx={{ fontFamily: '"Playfair Display", serif', fontSize: 25, fontWeight: 600 }}>{qty(p.quantity)}</Typography>
                          <Typography variant="caption" color="text.secondary">Minimum {qty(p.minStock)}</Typography>
                        </Box>
                        <Box sx={{ textAlign: 'right' }}>
                          <Typography fontWeight={600}>{app.money(num(p.quantity) * num(p.cost))}</Typography>
                          <Typography variant="caption" color="text.secondary">{app.money(p.cost)} per unit</Typography>
                        </Box>
                      </Stack>
                      <ProductStatus product={p} />
                      {p.expiryDate && (
                        <Typography variant="caption" color={isExpired(p) ? 'error.main' : 'text.secondary'} component="div" sx={{ mt: 1 }}>
                          Expires {app.date(p.expiryDate)}
                        </Typography>
                      )}
                      <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
                        <Button fullWidth variant="outlined" onClick={() => app.open('stockAdjust', { id: p.id })}>Adjust stock</Button>
                        <Button aria-label={`Edit ${productName(p)}`} onClick={() => app.open('productForm', { id: p.id })} sx={{ minWidth: 44, px: 1 }}><EditOutlined fontSize="small" /></Button>
                        <Button color="error" aria-label={`Delete ${productName(p)}`} onClick={() => removeProduct(p)} sx={{ minWidth: 44, px: 1 }}><DeleteOutlined fontSize="small" /></Button>
                      </Stack>
                    </CardContent>
                  </Card>
                ))}
              </Grid>
            )}
            <LoadMore shown={limit} total={filtered.length} onClick={more} />
          </>
        )}

        {tab === 'shopping' && <ShoppingList products={low} />}
        {tab === 'history' && (
          <Section title="Stock movement history" subtitle="Includes products automatically deducted when saving service records.">
            <MovementList movements={sortedMovements(data.stock_movements)} showProduct />
          </Section>
        )}
      </Stack>
    </Box>
  );
}
