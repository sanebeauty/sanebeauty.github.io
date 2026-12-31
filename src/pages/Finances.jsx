import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, Chip, Divider, MenuItem, Stack, Tab, Tabs,
  TextField, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditOutlined from '@mui/icons-material/EditOutlined';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import TrendingUp from '@mui/icons-material/TrendingUp';
import TrendingDown from '@mui/icons-material/TrendingDown';
import RepeatIcon from '@mui/icons-material/Repeat';
import { useApp } from '../context.jsx';
import {
  ClientPicker, Empty, FormDialog, Grid, PageHeader, SearchField, Section, StatCard,
} from '../components/common.jsx';
import {
  Breakdown, EntityForm, ImageDialog, LoadMore, Missing, PeriodFilter, ProfitBanner,
  dateError, inRange, pageSx, positiveAmount, useLimit, usePeriod,
} from '../components/finance/shared.jsx';
import { PAYMENT_METHODS } from '../lib/constants.js';
import { findById, generateRecurringExpenses } from '../lib/domain.js';
import { buildReport, expenseCategoryName, paymentBreakdown } from '../lib/reports.js';
import { addMonths, num, round, sum, today, uid } from '../lib/utils.js';

function linkedTarget(data, payment) {
  if (payment.invoiceId && findById(data.invoices, payment.invoiceId)) {
    return { type: 'invoiceView', id: payment.invoiceId, label: 'View invoice' };
  }
  if (payment.kind === 'deposit') {
    if (payment.appointmentId && findById(data.appointments, payment.appointmentId)) {
      return { type: 'appointmentView', id: payment.appointmentId, label: 'View appointment' };
    }
  }
  if (payment.recordId && findById(data.service_records, payment.recordId)) {
    return { type: 'recordView', id: payment.recordId, label: 'View service record' };
  }
  if (payment.appointmentId && findById(data.appointments, payment.appointmentId)) {
    return { type: 'appointmentView', id: payment.appointmentId, label: 'View appointment' };
  }
  return null;
}

function openReceipt(app, payment) {
  if (payment.invoiceId && findById(app.data.invoices, payment.invoiceId)) {
    app.open('invoiceView', { id: payment.invoiceId });
  } else if (payment.kind === 'service' && payment.recordId && findById(app.data.service_records, payment.recordId)) {
    app.open('receipt', { recordId: payment.recordId });
  } else {
    app.open('receipt', { paymentId: payment.id });
  }
}

async function deleteIncome(app, payment) {
  return app.remove((tx) => {
    const current = tx.get('payments', payment.id);
    if (!current) throw new Error('This income entry no longer exists.');
    if (current.kind !== 'other') throw new Error('Change this payment from its related service record or appointment.');
    tx.delete('payments', current.id);
  }, {
    title: 'Delete income?',
    message: `${payment.description || payment.category || 'Income'} (${app.money(payment.amount)}) will be deleted.`,
    success: 'Income deleted',
  });
}

export function IncomeForm({ id, onClose }) {
  const app = useApp();
  const { data } = app;
  const payment = id ? findById(data.payments, id) : null;
  const [initial] = useState(() => payment ? {
    date: payment.date || today(),
    amount: payment.amount ?? '',
    method: payment.method || 'Cash',
    category: payment.category || 'Product sales',
    description: payment.description || '',
    clientId: payment.clientId || '',
  } : {
    date: today(), amount: '', method: 'Cash', category: 'Product sales',
    description: '', clientId: '',
  });

  if (id && !payment) return <Missing title="Income entry unavailable" onClose={onClose} />;

  if (payment && payment.kind !== 'other') {
    const target = linkedTarget(data, payment);
    return (
      <FormDialog title="Linked payment" onClose={onClose} hideSubmit>
        <Stack spacing={2}>
          <Alert severity="info">
            This payment was recorded automatically. Edit or delete it from the related invoice, service record or appointment to keep your records consistent.
          </Alert>
          <Box>
            <Typography fontWeight={600}>{payment.description || payment.category}</Typography>
            <Typography color="text.secondary">{app.date(payment.date)} · {payment.method}</Typography>
            <Typography variant="h5" sx={{ mt: 1 }}>{app.money(payment.amount)}</Typography>
          </Box>
          {target ? (
            <Button variant="contained" onClick={() => { onClose(); app.open(target.type, { id: target.id }); }}>
              {target.label}
            </Button>
          ) : <Alert severity="warning">The related invoice, service record or appointment is no longer available.</Alert>}
          {!payment.invoiceId && <Button variant="outlined" startIcon={<ReceiptLongOutlined />} onClick={() => openReceipt(app, payment)}>View receipt</Button>}
        </Stack>
      </FormDialog>
    );
  }

  const categories = [...new Set([
    'Product sales', 'Gift cards', 'Training', 'Other income',
    ...data.payments.filter((p) => p.kind === 'other').map((p) => p.category).filter(Boolean),
  ])];

  const fields = [
    { name: 'date', label: 'Date', type: 'date', required: true, validate: dateError },
    { name: 'amount', label: 'Amount received', type: 'number', required: true, min: 0.01, step: '0.01', validate: positiveAmount },
    {
      name: 'category', type: 'custom', full: true,
      render: (v, set) => (
        <Autocomplete
          freeSolo
          options={categories}
          value={v.category || ''}
          inputValue={v.category || ''}
          onInputChange={(_, value) => set('category', value)}
          onChange={(_, value) => set('category', value || '')}
          renderInput={(params) => (
            <TextField {...params} label="Income category" required helperText="Choose a category or type your own." />
          )}
        />
      ),
    },
    { name: 'method', label: 'Payment method', type: 'select', options: PAYMENT_METHODS, required: true },
    {
      name: 'clientId', type: 'custom',
      render: (v, set) => <ClientPicker value={v.clientId} onChange={(value) => set('clientId', value)} required={false} label="Client (optional)" />,
    },
    { name: 'description', label: 'Description', type: 'multiline', required: true, placeholder: 'For example, retail shampoo sale' },
  ];

  return (
    <EntityForm
      title={id ? 'Edit income' : 'Add other income'}
      initial={initial}
      fields={fields}
      onClose={onClose}
      onDelete={id ? async () => {
        const result = await deleteIncome(app, payment);
        if (result !== false) onClose();
      } : undefined}
      onSave={async (v) => {
        if (!String(v.category || '').trim()) throw new Error('Enter an income category.');
        await app.run((tx) => {
          const current = id ? tx.get('payments', id) : null;
          if (id && !current) throw new Error('This income entry no longer exists.');
          if (current && current.kind !== 'other') throw new Error('Change this payment from its related service record or appointment.');
          if (v.clientId && !tx.get('clients', v.clientId)) throw new Error('The selected client no longer exists.');
          return tx.put('payments', {
            ...(current || {}),
            id: id || uid(),
            kind: 'other',
            date: v.date,
            amount: round(v.amount),
            tip: 0,
            method: v.method,
            category: String(v.category).trim(),
            description: String(v.description).trim(),
            clientId: v.clientId || '',
          });
        }, { message: id ? 'Income updated' : 'Income added', throwError: true });
        onClose();
      }}
    >
      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
        Income from completed services is recorded automatically.
      </Typography>
    </EntityForm>
  );
}

function pastOccurrences(template) {
  const dates = [];
  for (let i = 1; i <= 600; i++) {
    const date = addMonths(template.date, i);
    if (date > today()) break;
    dates.push(date);
  }
  return dates;
}

function nextOccurrence(template) {
  const generated = new Set(template.generated || []);
  for (let i = 1; i <= 600; i++) {
    const date = addMonths(template.date, i);
    if (!generated.has(date)) return date;
  }
  return '';
}

async function setRecurrence(app, expense, active) {
  return app.run((tx) => {
    const current = tx.get('expenses', expense.id);
    if (!current) throw new Error('This recurring expense no longer exists.');
    if (active) {
      // Skip months that passed while the recurring expense was stopped.
      const generated = [...new Set([...(current.generated || []), ...pastOccurrences(current)])];
      tx.put('expenses', { ...current, recurring: true, recurringActive: true, generated });
    } else {
      tx.put('expenses', { ...current, recurring: true, recurringActive: false });
    }
    return true;
  }, { message: active ? 'Monthly recurrence resumed' : 'Monthly recurrence stopped', undo: true });
}

async function deleteExpense(app, expense) {
  const children = app.data.expenses.filter((e) => e.recurringParentId === expense.id).length;
  return app.remove((tx) => {
    if (!tx.get('expenses', expense.id)) throw new Error('This expense no longer exists.');
    tx.delete('expenses', expense.id);
  }, {
    title: 'Delete expense?',
    message: expense.recurring
      ? `This recurring expense will be deleted and no further expenses will be generated.${children ? ` The ${children} previously generated ${children === 1 ? 'expense' : 'expenses'} will be kept.` : ''}`
      : `${expense.description || 'This expense'} (${app.money(expense.amount)}) will be deleted.`,
    success: 'Expense deleted',
  });
}

export function ExpenseForm({ id, onClose }) {
  const app = useApp();
  const { data } = app;
  const expense = id ? findById(data.expenses, id) : null;
  const [initial] = useState(() => expense ? {
    date: expense.date || today(),
    categoryId: expense.categoryId || '',
    amount: expense.amount ?? '',
    description: expense.description || '',
    method: expense.method || 'Card',
    receipt: expense.receipt || '',
    recurring: Boolean(expense.recurring && expense.recurringActive !== false),
  } : {
    date: today(),
    categoryId: data.expense_categories[0]?.id || '',
    amount: '', description: '', method: 'Card', receipt: '', recurring: false,
  });

  if (id && !expense) return <Missing title="Expense unavailable" onClose={onClose} />;

  const isChild = Boolean(expense?.recurringParentId);
  const parent = isChild ? findById(data.expenses, expense.recurringParentId) : null;

  const fields = [
    { name: 'date', label: 'Date', type: 'date', required: true, validate: dateError },
    { name: 'amount', label: 'Amount', type: 'number', required: true, min: 0.01, step: '0.01', validate: positiveAmount },
    {
      name: 'categoryId', label: 'Category', type: 'select', required: true,
      options: data.expense_categories.map((c) => ({ value: c.id, label: c.name })),
    },
    { name: 'method', label: 'Payment method', type: 'select', options: PAYMENT_METHODS, required: true },
    { name: 'description', label: 'Description', type: 'multiline', required: true },
    { name: 'receipt', label: 'Receipt photo (optional)', type: 'image' },
    !isChild && { name: 'recurring', label: 'Repeat every month', type: 'switch', full: true },
  ];

  return (
    <EntityForm
      title={id ? 'Edit expense' : 'Add expense'}
      initial={initial}
      fields={fields}
      onClose={onClose}
      onDelete={id ? async () => {
        const result = await deleteExpense(app, expense);
        if (result !== false) onClose();
      } : undefined}
      onSave={async (v) => {
        await app.run((tx) => {
          const current = id ? tx.get('expenses', id) : null;
          if (id && !current) throw new Error('This expense no longer exists.');
          if (!tx.get('expense_categories', v.categoryId)) throw new Error('Choose an available expense category.');

          const saved = {
            ...(current || {}),
            id: id || uid(),
            date: v.date,
            categoryId: v.categoryId,
            amount: round(v.amount),
            description: String(v.description).trim(),
            method: v.method,
            receipt: v.receipt || '',
          };

          if (current?.recurringParentId) {
            saved.recurring = false;
            saved.recurringActive = false;
          } else {
            const wasActive = Boolean(current?.recurring && current.recurringActive !== false);
            const active = Boolean(v.recurring);
            if (current && current.date !== v.date && (current.generated || []).length) {
              throw new Error('This recurring expense already has generated entries. Keep its original date, or stop this recurrence and create a new recurring expense.');
            }
            saved.recurring = active || Boolean(current?.recurring);
            saved.recurringActive = active;
            if (active && current?.recurring && !wasActive) {
              saved.generated = [...new Set([...(current.generated || []), ...pastOccurrences(saved)])];
            }
          }
          const result = tx.put('expenses', saved);
          if (saved.recurring && saved.recurringActive) generateRecurringExpenses(tx);
          return result;
        }, { message: id ? 'Expense updated' : 'Expense added', throwError: true });
        onClose();
      }}
    >
      {(v) => (
        <Stack spacing={1.5} sx={{ mt: 2 }}>
          {v.recurring && (
            <Alert severity="info">
              This expense repeats monthly on the same day, or on the last day of shorter months.
              {v.date && v.date < today() && !expense?.recurring ? ' Any monthly occurrences between this date and today will also be recorded.' : ''}
              {expense?.recurring ? ' Changes apply to future generated expenses.' : ''}
            </Alert>
          )}
          {isChild && (
            <Alert severity="info">
              This expense was generated from a monthly recurring expense. Editing it changes only this entry.
              {parent && (
                <Button size="small" onClick={() => app.open('expenseForm', { id: parent.id })} sx={{ display: 'flex', mt: 1 }}>
                  Open original recurring expense
                </Button>
              )}
            </Alert>
          )}
          {expense?.productId && findById(data.products, expense.productId) && (
            <Button variant="outlined" onClick={() => app.open('productView', { id: expense.productId })}>
              View purchased product
            </Button>
          )}
          {!data.expense_categories.length && (
            <Alert severity="warning">Add an expense category in the Categories tab before saving an expense.</Alert>
          )}
        </Stack>
      )}
    </EntityForm>
  );
}

function CategoryForm({ category, onClose }) {
  const app = useApp();
  return (
    <EntityForm
      title={category ? 'Edit expense category' : 'Add expense category'}
      initial={{ name: category?.name || '' }}
      fields={[{
        name: 'name', label: 'Category name', required: true, full: true, autoFocus: true,
        validate: (value) => app.data.expense_categories.some(
          (c) => c.id !== category?.id && c.name.trim().toLowerCase() === String(value).trim().toLowerCase(),
        ) ? 'A category with this name already exists.' : '',
      }]}
      onClose={onClose}
      onSave={async (v) => {
        await app.run((tx) => {
          const name = String(v.name).trim();
          if (!name) throw new Error('Enter a category name.');
          if (tx.all('expense_categories').some((c) => c.id !== category?.id && c.name.trim().toLowerCase() === name.toLowerCase())) {
            throw new Error('A category with this name already exists.');
          }
          const current = category ? tx.get('expense_categories', category.id) : null;
          if (category && !current) throw new Error('This category no longer exists.');
          return tx.put('expense_categories', { ...(current || {}), id: category?.id || uid(), name });
        }, { message: 'Category saved', throwError: true });
        onClose();
      }}
    />
  );
}

function DeleteCategory({ category, onClose }) {
  const app = useApp();
  const [replacement, setReplacement] = useState('');
  const used = app.data.expenses.filter((e) => e.categoryId === category.id);
  const alternatives = app.data.expense_categories.filter((c) => c.id !== category.id);

  return (
    <FormDialog
      title={`Delete ${category.name}?`}
      onClose={onClose}
      submitLabel="Reassign and delete"
      busy={false}
      hideSubmit={!alternatives.length}
      onSubmit={async () => {
        if (!replacement) throw new Error('Choose a category for the existing expenses.');
        const result = await app.remove((tx) => {
          if (!tx.get('expense_categories', category.id)) throw new Error('This category no longer exists.');
          if (replacement === category.id || !tx.get('expense_categories', replacement)) {
            throw new Error('Choose another available category.');
          }
          tx.find('expenses', (e) => e.categoryId === category.id).forEach((e) => {
            tx.put('expenses', { ...e, categoryId: replacement });
          });
          tx.delete('expense_categories', category.id);
        }, {
          title: 'Delete expense category?',
          message: `Move ${used.length} ${used.length === 1 ? 'expense' : 'expenses'} to ${expenseCategoryName(app.data, replacement)} and delete ${category.name}.`,
          success: 'Category deleted and expenses reassigned',
        });
        if (result !== false) onClose();
      }}
    >
      <Stack spacing={2}>
        <Typography>
          {used.length} {used.length === 1 ? 'expense uses' : 'expenses use'} this category.
          {alternatives.length ? ' Choose where to move them before deleting it.' : ' Create another category before deleting this one.'}
        </Typography>
        {alternatives.length > 0 && (
          <TextField select required label="Move expenses to" value={replacement} onChange={(e) => setReplacement(e.target.value)}>
            {alternatives.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
          </TextField>
        )}
      </Stack>
    </FormDialog>
  );
}

function Categories() {
  const app = useApp();
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const removeCategory = async (category) => {
    if (app.data.expenses.some((e) => e.categoryId === category.id)) {
      setDeleting(category);
      return;
    }
    await app.remove((tx) => {
      if (tx.find('expenses', (e) => e.categoryId === category.id).length) {
        throw new Error('This category now contains expenses. Reassign them before deleting it.');
      }
      tx.delete('expense_categories', category.id);
    }, {
      title: 'Delete expense category?',
      message: `${category.name} will be deleted.`,
      success: 'Category deleted',
    });
  };

  return (
    <Section
      title="Expense categories"
      subtitle="Organize your expenses for reporting and taxes."
      action={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing({ category: null })}>Add</Button>}
    >
      {!app.data.expense_categories.length && <Empty title="No expense categories" description="Add a category to start recording expenses." />}
      <Stack divider={<Divider flexItem />}>
        {app.data.expense_categories.map((c) => {
          const count = app.data.expenses.filter((e) => e.categoryId === c.id).length;
          return (
            <Stack key={c.id} direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ py: 1.25 }}>
              <Box sx={{ minWidth: 0 }}>
                <Typography fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>{c.name}</Typography>
                <Typography variant="body2" color="text.secondary">{count} {count === 1 ? 'expense' : 'expenses'} in total</Typography>
              </Box>
              <Stack direction="row">
                <Button aria-label={`Edit ${c.name}`} onClick={() => setEditing({ category: c })} sx={{ minWidth: 44, px: 1 }}><EditOutlined fontSize="small" /></Button>
                <Button color="error" aria-label={`Delete ${c.name}`} onClick={() => removeCategory(c)} sx={{ minWidth: 44, px: 1 }}><DeleteOutlined fontSize="small" /></Button>
              </Stack>
            </Stack>
          );
        })}
      </Stack>
      {editing && <CategoryForm category={editing.category} onClose={() => setEditing(null)} />}
      {deleting && <DeleteCategory category={deleting} onClose={() => setDeleting(null)} />}
    </Section>
  );
}

function Recurring() {
  const app = useApp();
  const templates = app.data.expenses.filter((e) => e.recurring && !e.recurringParentId)
    .sort((a, b) => Number(b.recurringActive !== false) - Number(a.recurringActive !== false));
  const active = templates.filter((e) => e.recurringActive !== false);

  return (
    <Stack spacing={2}>
      <Section
        title="Recurring expenses"
        subtitle={`${active.length} active · ${app.money(sum(active, (e) => e.amount))} per month`}
        action={<Button variant="contained" startIcon={<AddIcon />} onClick={() => app.open('expenseForm')}>Add</Button>}
      >
        {!templates.length ? (
          <Empty title="No recurring expenses" description="When adding an expense, turn on Repeat every month for rent, subscriptions, and other regular costs." icon={<RepeatIcon />} />
        ) : (
          <Stack divider={<Divider flexItem />}>
            {templates.map((e) => {
              const running = e.recurringActive !== false;
              const next = running ? nextOccurrence(e) : '';
              return (
                <Box key={e.id} sx={{ py: 2 }}>
                  <Stack direction="row" justifyContent="space-between" spacing={2}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>{e.description || expenseCategoryName(app.data, e.categoryId)}</Typography>
                      <Typography variant="body2" color="text.secondary">
                        {expenseCategoryName(app.data, e.categoryId)} · {e.method} · Started {app.date(e.date)}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {running ? `Next occurrence: ${app.date(next)}` : 'Recurrence stopped'}
                      </Typography>
                    </Box>
                    <Stack alignItems="flex-end" spacing={0.5}>
                      <Typography fontWeight={600}>{app.money(e.amount)}</Typography>
                      <Chip size="small" label={running ? 'Active' : 'Stopped'} color={running ? 'success' : 'default'} variant="outlined" />
                    </Stack>
                  </Stack>
                  <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mt: 1.5 }}>
                    <Button variant="outlined" onClick={() => app.open('expenseForm', { id: e.id })}>Edit</Button>
                    <Button variant="outlined" onClick={() => setRecurrence(app, e, !running)}>
                      {running ? 'Stop recurrence' : 'Resume recurrence'}
                    </Button>
                    <Button color="error" onClick={() => deleteExpense(app, e)}>Delete</Button>
                  </Stack>
                </Box>
              );
            })}
          </Stack>
        )}
      </Section>
    </Stack>
  );
}

function Transactions({ tab, period }) {
  const app = useApp();
  const { data } = app;
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState('');
  const [category, setCategory] = useState('');
  const [image, setImage] = useState(null);

  useEffect(() => { setCategory(''); }, [tab]);

  const entries = useMemo(() => {
    if (period.error) return [];
    const income = tab === 'expenses' ? [] : data.payments
      .filter((p) => inRange(p.date, period.start, period.end))
      .map((p) => ({ type: 'income', item: p }));
    const expenses = tab === 'income' ? [] : data.expenses
      .filter((e) => inRange(e.date, period.start, period.end))
      .map((e) => ({ type: 'expense', item: e }));
    const q = search.trim().toLowerCase();
    return [...income, ...expenses].filter(({ type, item }) => {
      if (method && item.method !== method) return false;
      if (tab === 'expenses' && category && item.categoryId !== category) return false;
      if (tab === 'income' && category && item.kind !== category) return false;
      if (!q) return true;
      const cat = type === 'expense' ? expenseCategoryName(data, item.categoryId) : item.category;
      const client = item.clientId ? findById(data.clients, item.clientId)?.name : '';
      return [item.description, cat, client, item.method, item.amount].some((v) => String(v ?? '').toLowerCase().includes(q));
    }).sort((a, b) => String(b.item.date).localeCompare(String(a.item.date)));
  }, [data, tab, period.start, period.end, period.error, search, method, category]);

  const [limit, more] = useLimit(JSON.stringify([tab, period.start, period.end, search, method, category]), 30);

  return (
    <Section title={tab === 'income' ? 'Income' : tab === 'expenses' ? 'Expenses' : 'All transactions'} subtitle={`${entries.length} ${entries.length === 1 ? 'transaction' : 'transactions'}`}>
      <Stack spacing={2} sx={{ mb: 2 }}>
        <SearchField value={search} onChange={setSearch} placeholder="Search transactions…" />
        <Grid columns={tab === 'overview' ? 1 : 2}>
          <TextField select label="Payment method" value={method} onChange={(e) => setMethod(e.target.value)}>
            <MenuItem value="">All payment methods</MenuItem>
            {PAYMENT_METHODS.map((m) => <MenuItem key={m} value={m}>{m}</MenuItem>)}
          </TextField>
          {tab === 'expenses' && (
            <TextField select label="Expense category" value={category} onChange={(e) => setCategory(e.target.value)}>
              <MenuItem value="">All categories</MenuItem>
              {data.expense_categories.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
            </TextField>
          )}
          {tab === 'income' && (
            <TextField select label="Income type" value={category} onChange={(e) => setCategory(e.target.value)}>
              <MenuItem value="">All income</MenuItem>
              <MenuItem value="service">Services</MenuItem>
              <MenuItem value="deposit">Deposits</MenuItem>
              <MenuItem value="invoice">Invoice payments</MenuItem>
              <MenuItem value="other">Other income</MenuItem>
            </TextField>
          )}
        </Grid>
      </Stack>

      {!entries.length ? (
        <Empty
          title="No transactions found"
          description="Add income or expenses, or choose another period."
          icon={<ReceiptLongOutlined />}
        />
      ) : (
        <Stack divider={<Divider flexItem />}>
          {entries.slice(0, limit).map(({ type, item }) => {
            const income = type === 'income';
            const breakdown = income ? paymentBreakdown(data, item) : null;
            const record = income && item.recordId ? findById(data.service_records, item.recordId) : null;
            const client = item.clientId ? findById(data.clients, item.clientId) : null;
            const categoryName = income ? item.category || 'Other income' : expenseCategoryName(data, item.categoryId);
            return (
              <Box key={`${type}-${item.id}`} sx={{ py: 2 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>{item.description || categoryName}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {[app.date(item.date), categoryName, item.method, client?.name].filter(Boolean).join(' · ')}
                    </Typography>
                  </Box>
                  <Typography fontWeight={700} color={income ? 'success.main' : 'error.main'} sx={{ flexShrink: 0 }}>
                    {income ? '+' : '−'}{app.money(item.amount)}
                  </Typography>
                </Stack>
                <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 1 }}>
                  {income && item.kind !== 'other' && <Chip size="small" variant="outlined" label={{ deposit: 'Deposit', invoice: 'Invoice payment' }[item.kind] || 'Completed service'} />}
                  {income && breakdown.tip > 0 && <Chip size="small" variant="outlined" label={`Includes ${app.money(breakdown.tip)} tip`} />}
                  {record && num(record.discount) > 0 && item.kind === 'service' && (
                    <Chip size="small" variant="outlined" label={`Service discount ${app.money(record.discount)}`} />
                  )}
                  {!income && item.recurring && (
                    <Chip size="small" variant="outlined" label={item.recurringActive !== false ? 'Repeats monthly' : 'Recurrence stopped'} />
                  )}
                  {!income && item.recurringParentId && <Chip size="small" variant="outlined" label="Monthly occurrence" />}
                  {!income && item.productId && <Chip size="small" variant="outlined" label="Inventory purchase" />}
                </Stack>
                <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap" alignItems="center" sx={{ mt: 1 }}>
                  {income ? (
                    <>
                      <Button size="small" startIcon={<ReceiptLongOutlined />} onClick={() => openReceipt(app, item)}>{item.invoiceId ? 'Invoice' : 'Receipt'}</Button>
                      <Button size="small" startIcon={<EditOutlined />} onClick={() => app.open('incomeForm', { id: item.id })}>Edit</Button>
                      <Button
                        size="small" color="error" startIcon={<DeleteOutlined />}
                        onClick={() => item.kind === 'other' ? deleteIncome(app, item) : app.open('incomeForm', { id: item.id })}
                      >
                        Delete
                      </Button>
                    </>
                  ) : (
                    <>
                      {item.receipt && <Button size="small" startIcon={<ReceiptLongOutlined />} onClick={() => setImage(item.receipt)}>View receipt</Button>}
                      <Button size="small" startIcon={<EditOutlined />} onClick={() => app.open('expenseForm', { id: item.id })}>Edit</Button>
                      <Button size="small" color="error" startIcon={<DeleteOutlined />} onClick={() => deleteExpense(app, item)}>Delete</Button>
                      {item.recurring && item.recurringActive !== false && (
                        <Button size="small" color="inherit" onClick={() => setRecurrence(app, item, false)}>Stop recurrence</Button>
                      )}
                    </>
                  )}
                </Stack>
              </Box>
            );
          })}
        </Stack>
      )}
      <LoadMore shown={limit} total={entries.length} onClick={more} />
      <ImageDialog src={image} title="Expense receipt" onClose={() => setImage(null)} />
    </Section>
  );
}

export default function Finances() {
  const app = useApp();
  const period = usePeriod('monthly', true);
  const validTabs = ['overview', 'income', 'expenses', 'recurring', 'categories'];
  const [tab, setTab] = useState(() => validTabs.includes(app.params?.tab) ? app.params.tab : 'overview');

  useEffect(() => {
    if (['overview', 'income', 'expenses', 'recurring', 'categories'].includes(app.params?.tab)) {
      setTab(app.params.tab);
    }
  }, [app.params?.tab]);

  const report = useMemo(
    () => period.error ? null : buildReport(app.data, period.start, period.end),
    [app.data, period.start, period.end, period.error],
  );
  const financial = !['recurring', 'categories'].includes(tab);

  return (
    <Box sx={pageSx}>
      <PageHeader
        title="Finances"
        subtitle="Track income, expenses, and your salon's profit."
        actions={(
          <>
            <Button variant="outlined" startIcon={<AddIcon />} onClick={() => app.open('expenseForm')}>Add expense</Button>
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => app.open('incomeForm')}>Add income</Button>
          </>
        )}
      />
      <Stack spacing={2.5}>
        <Tabs value={tab} onChange={(_, value) => setTab(value)} variant="scrollable" scrollButtons="auto" aria-label="Finance sections"
          sx={{
            '@media (max-width: 599.95px)': {
              '& .MuiTabs-list': { display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))' },
              '& .MuiTab-root': { gridColumn: 'span 2', px: .5 },
              '& .MuiTab-root:nth-of-type(n+4)': { gridColumn: 'span 3' },
            },
          }}>
          <Tab value="overview" label="Overview" />
          <Tab value="income" label="Income" />
          <Tab value="expenses" label="Expenses" />
          <Tab value="recurring" label="Recurring" />
          <Tab value="categories" label="Categories" />
        </Tabs>

        {financial && <Section><PeriodFilter period={period} allowAll /></Section>}

        {financial && report && (
          <>
            <Grid columns={{ xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))' }}>
              <StatCard label="Total income" value={app.money(report.income)} color="success.main" icon={<TrendingUp />} hint="Including tips" />
              <StatCard label="Total expenses" value={app.money(report.expenses)} color="error.main" icon={<TrendingDown />} />
              <Box sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }}>
                <StatCard label="Tips" value={app.money(report.tips)} hint={`${app.money(report.revenue)} income excluding tips`} />
              </Box>
            </Grid>
            <ProfitBanner income={report.income} expenses={report.expenses} />
          </>
        )}

        {tab === 'overview' && report && (
          <Grid columns={2}>
            <Section title="Income by category" subtitle="Excluding tips">
              <Breakdown items={report.incomeByCategory} limit={6} empty="No income for this period" />
            </Section>
            <Section title="Expenses by category">
              <Breakdown items={report.expensesByCategory} limit={6} empty="No expenses for this period" />
            </Section>
          </Grid>
        )}

        {financial && <Transactions tab={tab} period={period} />}
        {tab === 'recurring' && <Recurring />}
        {tab === 'categories' && <Categories />}

        {tab === 'overview' && (
          <Box>
            <Button variant="outlined" onClick={() => app.go('reports', {
              period: period.mode === 'all' ? 'yearly' : period.mode,
              month: period.month, year: period.year,
              start: period.customStart, end: period.customEnd,
            })}>
              View detailed reports
            </Button>
          </Box>
        )}
      </Stack>
    </Box>
  );
}
