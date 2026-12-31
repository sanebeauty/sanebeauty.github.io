import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, AppBar, Badge, Box, BottomNavigation, BottomNavigationAction, Button,
  CircularProgress, Dialog, DialogContent, Divider, Drawer, Fab, IconButton,
  InputAdornment, List, ListItemButton, ListItemIcon, ListItemText, Menu,
  MenuItem, Popover, Stack, TextField, Toolbar, Tooltip, Typography, useMediaQuery,
} from '@mui/material';
import { ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import HomeOutlined from '@mui/icons-material/HomeOutlined';
import PeopleOutline from '@mui/icons-material/PeopleOutline';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import ContentCutOutlined from '@mui/icons-material/ContentCutOutlined';
import HistoryOutlined from '@mui/icons-material/HistoryOutlined';
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined';
import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined';
import BarChartOutlined from '@mui/icons-material/BarChartOutlined';
import FavoriteBorder from '@mui/icons-material/FavoriteBorder';
import SettingsOutlined from '@mui/icons-material/SettingsOutlined';
import MoreHoriz from '@mui/icons-material/MoreHoriz';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import NotificationsNone from '@mui/icons-material/NotificationsNone';
import DarkModeOutlined from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlined from '@mui/icons-material/LightModeOutlined';
import LockOutlined from '@mui/icons-material/LockOutlined';
import CloseIcon from '@mui/icons-material/Close';
import CloudDoneOutlined from '@mui/icons-material/CloudDoneOutlined';
import CloudOffOutlined from '@mui/icons-material/CloudOffOutlined';
import SyncIcon from '@mui/icons-material/Sync';
import PersonAddAltOutlined from '@mui/icons-material/PersonAddAltOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import RequestQuoteOutlined from '@mui/icons-material/RequestQuoteOutlined';

import { makeTheme } from './theme.js';
import { AppProvider, useApp } from './context.jsx';
import { Logo, Empty } from './components/common.jsx';
import { initialize, useStore, lockApp, getLockConfig, syncNow, transact } from './lib/store.js';
import { useThemeMode, setThemeMode } from './lib/preferences.js';
import { readLocal, writeLocal } from './lib/storage.js';
import { today } from './lib/utils.js';
import {
  appointmentTitle, clientName, productName, generateRecurringExpenses, recordTitle,
} from './lib/domain.js';
import { invoiceSummary, sortInvoicesDesc } from './lib/invoices.js';
import { getSupabase } from './lib/cloud.js';

import Auth, { LockScreen } from './pages/Auth.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Clients, { ClientForm } from './pages/Clients.jsx';
import ClientProfile from './pages/ClientProfile.jsx';
import Records, { RecordForm, RecordView, Receipt } from './pages/Records.jsx';
import Calendar, { AppointmentForm, AppointmentView, BlockForm } from './pages/Calendar.jsx';
import Services, { ServiceForm, CategoryForm } from './pages/Services.jsx';
import Inventory, { ProductForm, ProductView, StockAdjust } from './pages/Inventory.jsx';
import Finances, { ExpenseForm, IncomeForm } from './pages/Finances.jsx';
import Invoices, { InvoiceForm, InvoicePaymentForm, InvoiceView } from './pages/Invoices.jsx';
import Reports from './pages/Reports.jsx';
import FollowUps from './pages/FollowUps.jsx';
import Settings from './pages/Settings.jsx';

const NAV = [
  { id: 'dashboard', label: 'Home', icon: <HomeOutlined /> },
  { id: 'calendar', label: 'Calendar', icon: <CalendarMonthOutlined /> },
  { id: 'clients', label: 'Clients', icon: <PeopleOutline /> },
  { id: 'records', label: 'Service history', icon: <HistoryOutlined /> },
  { id: 'services', label: 'Service menu', icon: <ContentCutOutlined /> },
  { id: 'inventory', label: 'Inventory', icon: <Inventory2Outlined /> },
  { id: 'invoices', label: 'Invoices', icon: <RequestQuoteOutlined /> },
  { id: 'finances', label: 'Finances', icon: <AccountBalanceWalletOutlined /> },
  { id: 'reports', label: 'Reports', icon: <BarChartOutlined /> },
  { id: 'followups', label: 'Client care', icon: <FavoriteBorder /> },
  { id: 'settings', label: 'Settings', icon: <SettingsOutlined /> },
];

const PAGES = {
  dashboard: Dashboard, clients: Clients, client: ClientProfile, calendar: Calendar,
  records: Records, services: Services, inventory: Inventory, invoices: Invoices, finances: Finances,
  reports: Reports, followups: FollowUps, settings: Settings,
};

const MODALS = {
  clientForm: ClientForm,
  recordForm: RecordForm,
  recordView: RecordView,
  receipt: Receipt,
  appointmentForm: AppointmentForm,
  appointmentView: AppointmentView,
  blockForm: BlockForm,
  serviceForm: ServiceForm,
  categoryForm: CategoryForm,
  productForm: ProductForm,
  productView: ProductView,
  stockAdjust: StockAdjust,
  expenseForm: ExpenseForm,
  incomeForm: IncomeForm,
  invoiceForm: InvoiceForm,
  invoiceView: InvoiceView,
  invoicePayment: InvoicePaymentForm,
};

function renderModal(type, props) {
  const Component = MODALS[type];
  return Component ? <Component {...props} /> : null;
}

const SIDEBAR = 248;

// Keep every navigation item visible by scaling only the navigation when needed.
function FitNavigation({ children, fill = true }) {
  const outerRef = useRef(null);
  const innerRef = useRef(null);
  const [layout, setLayout] = useState({ scale: 1, width: 0, height: 0 });

  React.useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return undefined;

    const measure = () => {
      const width = outer.clientWidth;
      const height = fill ? outer.clientHeight : Math.max(0, window.innerHeight - 24);
      if (!width || !height) return;

      // Measure the natural layout before applying any scaling.
      const previous = inner.getAttribute('style');
      inner.style.transform = 'none';
      inner.style.width = `${width}px`;
      inner.style.height = 'auto';
      inner.style.minHeight = fill ? `${height}px` : '0';
      const natural = Math.max(inner.scrollHeight, inner.offsetHeight);
      let scale = Math.min(1, height / Math.max(natural, 1));

      if (scale < 1) {
        // Expanding the logical width preserves the rendered width after scaling.
        inner.style.width = `${width / scale}px`;
        inner.style.minHeight = '0';
        const expanded = Math.max(inner.scrollHeight, inner.offsetHeight);
        scale = Math.min(1, height / Math.max(expanded, 1));
      }

      const contentHeight = Math.max(inner.scrollHeight, inner.offsetHeight);
      if (previous === null) inner.removeAttribute('style');
      else inner.setAttribute('style', previous);

      const next = {
        scale,
        width: width / scale,
        height: fill ? height / scale : Math.min(height, contentHeight * scale),
      };
      setLayout((old) => (
        Math.abs(old.scale - next.scale) < 0.001 &&
        Math.abs(old.width - next.width) < 0.5 &&
        Math.abs(old.height - next.height) < 0.5 ? old : next
      ));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    window.addEventListener('resize', measure);
    document.fonts?.ready.then(measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [fill]);

  return (
    <Box
      ref={outerRef}
      sx={{
        position: 'relative', width: '100%', overflow: 'hidden',
        ...(fill ? { flex: 1, height: '100%', minHeight: 0 } : {}),
      }}
      style={!fill && layout.height ? { height: layout.height } : undefined}
    >
      <Box
        ref={innerRef}
        sx={{ display: 'flex', flexDirection: 'column', transformOrigin: 'top left' }}
        style={{
          width: layout.width ? layout.width : '100%',
          height: fill && layout.height ? layout.height : 'auto',
          transform: layout.scale < 1 ? `scale(${layout.scale})` : 'none',
        }}
      >
        {children}
      </Box>
    </Box>
  );
}

function GlobalSearch({ onClose }) {
  const { data, go, open, date, time, money } = useApp();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const results = useMemo(() => {
    if (!q) return [];
    const match = (...values) => values.some((v) => String(v ?? '').toLowerCase().includes(q));
    const groups = [];
    const clients = data.clients.filter((c) => match(c.name, c.phone, c.email, ...(c.tags || []))).slice(0, 6);
    const appointments = data.appointments.filter((a) =>
      match(clientName(data, a.clientId), appointmentTitle(data, a), a.date, a.notes, a.title)).slice(0, 6);
    const services = data.services.filter((s) => match(s.name, s.description, data.categories.find((c) => c.id === s.categoryId)?.name)).slice(0, 6);
    const products = data.products.filter((p) => match(p.brand, p.line, p.shade, p.type, p.supplier)).slice(0, 6);
    const records = data.service_records.filter((r) => match(clientName(data, r.clientId), recordTitle(r), r.notes)).slice(0, 4);

    if (clients.length) groups.push({
      title: 'Clients',
      items: clients.map((c) => ({ id: c.id, title: c.name, subtitle: c.phone || c.email, action: () => go('client', { id: c.id }) })),
    });
    if (appointments.length) groups.push({
      title: 'Appointments',
      items: appointments.map((a) => ({
        id: a.id,
        title: a.type === 'block' ? a.title : `${clientName(data, a.clientId)} — ${appointmentTitle(data, a)}`,
        subtitle: `${date(a.date)} · ${a.allDay ? 'All day' : time(a.time)}`,
        action: () => open('appointmentView', { id: a.id }),
      })),
    });
    if (services.length) groups.push({
      title: 'Services',
      items: services.map((s) => ({ id: s.id, title: s.name, subtitle: money(s.price), action: () => open('serviceForm', { id: s.id }) })),
    });
    if (products.length) groups.push({
      title: 'Products',
      items: products.map((p) => ({ id: p.id, title: productName(p), subtitle: `${p.type} · ${p.quantity} in stock`, action: () => open('productView', { id: p.id }) })),
    });
    if (records.length) groups.push({
      title: 'Service history',
      items: records.map((r) => ({ id: r.id, title: `${clientName(data, r.clientId)} — ${recordTitle(r)}`, subtitle: date(r.date), action: () => open('recordView', { id: r.id }) })),
    });
    const invoices = sortInvoicesDesc(data.invoices.filter((i) => match(i.number, clientName(data, i.clientId)))).slice(0, 4);
    if (invoices.length) groups.push({
      title: 'Invoices',
      items: invoices.map((i) => {
        const { total, status } = invoiceSummary(data, i);
        return { id: i.id, title: `${i.number} — ${clientName(data, i.clientId)}`, subtitle: `${money(total)} · ${status}`, action: () => open('invoiceView', { id: i.id }) };
      }),
    });
    return groups;
  }, [q, data, go, open, date, time, money]);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" sx={{ '& .MuiDialog-container': { alignItems: { sm: 'flex-start' } }, '& .MuiDialog-paper': { mt: { sm: 10 } } }}>
      <DialogContent sx={{ p: 2 }}>
        <TextField
          autoFocus placeholder="Search clients, appointments, invoices, services…"
          value={query} onChange={(e) => setQuery(e.target.value)}
          slotProps={{
            input: {
              startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment>,
              endAdornment: <IconButton aria-label="Close search" onClick={onClose}><CloseIcon /></IconButton>,
            },
            htmlInput: { 'aria-label': 'Global search' },
          }}
        />
        <Box sx={{ maxHeight: '60vh', overflowY: 'auto', mt: 1 }}>
          {q && !results.length && <Empty title="No results found" description="Try a different name, phone number, service, or product." />}
          {!q && <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>Start typing to search across your salon.</Typography>}
          {results.map((g) => (
            <Box key={g.title} sx={{ mt: 1.5 }}>
              <Typography variant="overline" color="text.secondary" sx={{ px: 1 }}>{g.title}</Typography>
              <List dense disablePadding>
                {g.items.map((item) => (
                  <ListItemButton key={item.id} onClick={() => { onClose(); item.action(); }}>
                    <ListItemText primary={item.title} secondary={item.subtitle} />
                  </ListItemButton>
                ))}
              </List>
            </Box>
          ))}
        </Box>
      </DialogContent>
    </Dialog>
  );
}

function useReminders() {
  const { data, settings, open, user } = useApp();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  const reminders = useMemo(() => {
    if (!settings.remindersEnabled) return [];
    const lead = Number(settings.reminderMinutes || 30) * 60000;
    return data.appointments.filter((a) => {
      if (a.type === 'block' || !['Booked', 'Confirmed'].includes(a.status)) return false;
      const start = new Date(`${a.date}T${a.time}:00`).getTime();
      return start - now <= lead && start >= now - 15 * 60000;
    }).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  }, [data.appointments, settings.remindersEnabled, settings.reminderMinutes, now]);

  useEffect(() => {
    if (!user || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const key = `sane-notified:${user.id}`;
    const notified = readLocal(key, {}) || {};
    let changed = false;
    for (const a of reminders) {
      const id = `${a.id}:${a.date}:${a.time}`;
      if (notified[id]) continue;
      notified[id] = Date.now();
      changed = true;
      const title = `Upcoming appointment at ${a.time}`;
      const options = {
        body: `${clientName(data, a.clientId)} — ${appointmentTitle(data, a)}`,
        icon: '/icons/icon-192.png',
        tag: id,
      };
      const formatted = new Date(`${a.date}T${a.time}:00`);
      options.body = `${formatted.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: settings.timeFormat !== '24' })} · ${options.body}`;
      // Service worker notifications are required on Android and installed iOS apps.
      if (navigator.serviceWorker?.getRegistration) {
        navigator.serviceWorker.getRegistration().then((reg) => {
          if (reg) return reg.showNotification('Sané Beauty appointment reminder', options);
          new Notification('Sané Beauty appointment reminder', options);
        }).catch(() => {});
      } else {
        try { new Notification(title, options); } catch { /* In-app reminder remains available. */ }
      }
    }
    if (changed) {
      for (const [id, timestamp] of Object.entries(notified)) {
        if (Date.now() - timestamp > 7 * 86400000) delete notified[id];
      }
      writeLocal(key, notified);
    }
  }, [reminders, user, data, settings.timeFormat]);

  return { reminders, open };
}

function Shell() {
  const app = useApp();
  const { page, params, go, open, user, data, settings, syncStatus, pending } = app;
  const themeMode = useThemeMode();
  // Phones use bottom navigation; tablets and laptops use a sidebar.
  const isDesktop = useMediaQuery((theme) => theme.breakpoints.up('sm'));
  const fullSidebar = useMediaQuery((theme) => theme.breakpoints.up('lg'));
  const [fabAnchor, setFabAnchor] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifAnchor, setNotifAnchor] = useState(null);
  const [online, setOnline] = useState(navigator.onLine);
  const { reminders } = useReminders();
  const lastActivity = useRef(Date.now());

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      window.removeEventListener('keydown', key);
    };
  }, []);

  // Lock after inactivity when quick unlock is enabled.
  useEffect(() => {
    const activity = () => { lastActivity.current = Date.now(); };
    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((e) => window.addEventListener(e, activity, { passive: true }));
    const check = () => {
      const limit = Number(settings.autoLockMinutes);
      if (limit > 0 && Date.now() - lastActivity.current >= limit * 60000) lockApp();
    };
    const id = setInterval(check, 10000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(id);
      events.forEach((e) => window.removeEventListener(e, activity));
      document.removeEventListener('visibilitychange', check);
    };
  }, [settings.autoLockMinutes]);

  // Generate monthly recurring expenses on startup and once per day.
  const currentDay = today();
  const recurringSignature = data.expenses
    .filter((e) => e.recurring && !e.recurringParentId)
    .map((e) => `${e.id}:${e.date}:${e.recurringActive}`)
    .join('|');
  useEffect(() => {
    if (!recurringSignature) return;
    transact((tx) => generateRecurringExpenses(tx, currentDay)).catch(console.error);
  }, [recurringSignature, currentDay]);

  const Page = PAGES[page] || Dashboard;
  const active = page === 'clients' || page === 'client' ? 'clients' : page;
  const lockConfig = getLockConfig();

  const syncInfo = user.mode === 'local'
    ? { label: 'Saved on this device', icon: <CloudDoneOutlined fontSize="small" /> }
    : !online || syncStatus === 'offline'
      ? { label: `Offline${pending ? ` · ${pending} pending` : ''}`, icon: <CloudOffOutlined fontSize="small" /> }
      : syncStatus === 'syncing'
        ? { label: 'Syncing…', icon: <SyncIcon fontSize="small" /> }
        : syncStatus === 'error'
          ? { label: 'Sync needs attention', icon: <CloudOffOutlined fontSize="small" /> }
          : { label: 'Synced', icon: <CloudDoneOutlined fontSize="small" /> };

  const navigate = (id) => { go(id); setMoreOpen(false); };
  const quick = [
    { label: 'Appointment', icon: <CalendarMonthOutlined />, type: 'appointmentForm' },
    { label: 'Client', icon: <PersonAddAltOutlined />, type: 'clientForm' },
    { label: 'Service record', icon: <ContentCutOutlined />, type: 'recordForm' },
    { label: 'Invoice', icon: <RequestQuoteOutlined />, type: 'invoiceForm' },
    { label: 'Expense', icon: <ReceiptLongOutlined />, type: 'expenseForm' },
    { label: 'Product', icon: <Inventory2Outlined />, type: 'productForm' },
  ];

  const navList = (items) => (
    <List disablePadding sx={{ px: 1.5 }}>
      {items.map((item) => (
        <ListItemButton
          key={item.id}
          selected={active === item.id}
          onClick={() => navigate(item.id)}
          sx={{
            mb: 0.5, minHeight: 46,
            '&.Mui-selected': { bgcolor: 'soft.main', color: 'primary.main', '& .MuiListItemIcon-root': { color: 'primary.main' } },
            '&.Mui-selected:hover': { bgcolor: 'soft.main' },
          }}
        >
          <ListItemIcon sx={{ minWidth: 40 }}>{item.icon}</ListItemIcon>
          <ListItemText primary={item.label} slotProps={{ primary: { fontWeight: active === item.id ? 650 : 500, fontSize: 14 } }} />
        </ListItemButton>
      ))}
    </List>
  );

  const mobileIds = ['dashboard', 'calendar', 'clients', 'inventory'];

  return (
    <Box sx={{ display: 'flex', minHeight: '100dvh', bgcolor: 'background.default' }}>

      {isDesktop && (
        <Drawer
          variant="permanent"
          sx={{
            width: { sm: 84, md: 92, lg: SIDEBAR }, flexShrink: 0,
            '@media (min-width: 700px) and (max-width: 1199.95px) and (max-height: 520px)': { width: 164 },
            '& .MuiDrawer-paper': {
              width: { sm: 84, md: 92, lg: SIDEBAR },
              '@media (min-width: 700px) and (max-width: 1199.95px) and (max-height: 520px)': { width: 164 },
              height: '100dvh',
              borderRight: 1, borderColor: 'rgba(255,255,255,.08)',
              background: 'linear-gradient(180deg, #392A25 0%, #2C211E 100%)',
              color: '#F8EDE5', overflow: 'hidden',
              pt: 'env(safe-area-inset-top)', pb: 'env(safe-area-inset-bottom)',
            },
          }}
        >
          <FitNavigation>
            <Box sx={{
              flexShrink: 0, px: { sm: 1, lg: 2.5 }, py: 3,
              display: 'flex', justifyContent: { sm: 'center', lg: 'flex-start' },
              '@media (max-height: 760px)': { py: 1.5 },
              '@media (max-height: 480px)': { display: 'none' },
            }}>
              <Box sx={{ display: { sm: 'none', lg: 'block' } }}><Logo /></Box>
              <Box sx={{
                display: { sm: 'grid', lg: 'none' }, placeItems: 'center',
                width: 44, height: 44, borderRadius: '50%',
                border: '1px solid rgba(226,190,158,.45)',
                fontFamily: '"Playfair Display", serif', fontSize: 27,
                color: '#E8C6AC', fontStyle: 'italic',
                '@media (max-height: 760px)': { width: 32, height: 32, fontSize: 21 },
              }}>S</Box>
            </Box>

            <Box component="nav" aria-label="Main navigation" sx={{
              flex: 1, flexShrink: 0, pb: 1,
              '@media (max-height: 480px)': { pt: 1 },
            }}>
              <Typography sx={{
                display: { sm: 'none', lg: 'block' },
                px: 3.5, pb: 1.25, fontSize: 10.5, letterSpacing: '.16em',
                textTransform: 'uppercase', color: '#BCA596', fontWeight: 600,
                '@media (max-height: 760px)': { display: 'none' },
              }}>
                Workspace
              </Typography>
              <List disablePadding sx={{
                px: { sm: 1, lg: 1.5 }, display: 'flex', flexDirection: 'column', gap: .5,
                '@media (max-height: 760px)': { gap: .25 },
              }}>
                {NAV.map((item) => (
                  <Tooltip key={item.id} title={item.label} placement="right" disableHoverListener={fullSidebar} disableFocusListener={fullSidebar} disableTouchListener>
                    <ListItemButton
                      selected={active === item.id}
                      onClick={() => navigate(item.id)}
                      aria-label={item.label}
                      aria-current={active === item.id ? 'page' : undefined}
                      sx={{
                        flexShrink: 0,
                        flexDirection: { sm: 'column', lg: 'row' },
                        gap: { sm: .5, lg: 1.5 },
                        px: { sm: .5, lg: 2 },
                        py: { sm: 1.1, lg: 1 },
                        minHeight: 46,
                        color: '#DCCBC0',
                        '& svg': { fontSize: { sm: 23, lg: 21 } },
                        '&:hover': { bgcolor: 'rgba(255,255,255,.07)' },
                        '&.Mui-selected, &.Mui-selected:hover': { bgcolor: '#E8C6AC', color: '#38271F' },
                        '&.Mui-focusVisible': { outline: '2px solid #FFF8F1', outlineOffset: -2 },
                        '@media (max-height: 760px)': {
                          minHeight: 36, py: .5, gap: { sm: .25, lg: 1.25 },
                          '& svg': { fontSize: 20 },
                        },
                        '@media (max-height: 520px)': {
                          minHeight: 30, py: .25,
                          '& svg': { fontSize: 18 },
                        },
                        '@media (min-width: 700px) and (max-width: 1199.95px) and (max-height: 520px)': {
                          flexDirection: 'row', px: 1.25, gap: 1,
                          '& .MuiTypography-root': { fontSize: 12, textAlign: 'left' },
                        },
                      }}
                    >
                      {item.icon}
                      <Typography component="span" sx={{
                        fontSize: { sm: 10, lg: 14 },
                        fontWeight: active === item.id ? 650 : 500,
                        textAlign: { sm: 'center', lg: 'left' },
                        lineHeight: 1.2,
                      }}>
                        {item.label}
                      </Typography>
                    </ListItemButton>
                  </Tooltip>
                ))}
              </List>
            </Box>

            <Box sx={{
              display: { sm: 'none', lg: 'block' }, flexShrink: 0, p: 2,
              '@media (max-height: 680px)': { display: 'none' },
            }}>
              <Box sx={{
                p: 1.75, borderRadius: '14px', display: 'flex', alignItems: 'center', gap: 1.25,
                bgcolor: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.08)',
              }}>
                <Box sx={{
                  width: 36, height: 36, borderRadius: '50%', flexShrink: 0,
                  display: 'grid', placeItems: 'center', bgcolor: '#E8C6AC',
                  color: '#38271F', fontFamily: '"Playfair Display", serif', fontWeight: 600,
                }}>
                  {(settings.businessName || 'S').slice(0, 1)}
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="body2" fontWeight={600} noWrap>{settings.businessName}</Typography>
                  <Typography variant="caption" component="div" noWrap sx={{ color: '#C7B2A5' }}>{user.email}</Typography>
                </Box>
              </Box>
            </Box>
          </FitNavigation>
        </Drawer>
      )}

      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <AppBar
          position="sticky"
          elevation={0}
          color="inherit"
          sx={{
            bgcolor: 'background.paper',
            borderBottom: 1, borderColor: 'divider',
            pt: 'env(safe-area-inset-top)',
          }}
        >
          <Toolbar sx={{ gap: 0.5, px: { xs: 1.5, sm: 3 }, minHeight: { xs: 64, sm: 72 } }}>
            <Box role="button" tabIndex={0} onClick={() => go('dashboard')} onKeyDown={(e) => e.key === 'Enter' && go('dashboard')} sx={{ cursor: 'pointer', flex: 1, minWidth: 0 }}>
              <Logo />
            </Box>
            <Button
              variant="outlined" color="inherit" startIcon={<SearchIcon />}
              onClick={() => setSearchOpen(true)}
              sx={{
                display: { xs: 'none', sm: 'inline-flex' },
                borderColor: 'divider', bgcolor: 'background.default',
                color: 'text.secondary', minWidth: { sm: 150, lg: 280 },
                justifyContent: 'flex-start', mr: 1,
              }}
            >
              <Box component="span" sx={{ flex: 1, textAlign: 'left' }}>Search salon…</Box>
              <Box component="kbd" sx={{
                display: { xs: 'none', lg: 'inline' }, fontFamily: 'inherit',
                fontSize: 10, border: 1, borderColor: 'divider', borderRadius: 1, px: .6, py: .1,
              }}>Ctrl K</Box>
            </Button>
            <IconButton aria-label="Search" onClick={() => setSearchOpen(true)} sx={{ display: { xs: 'inline-flex', sm: 'none' } }}><SearchIcon /></IconButton>
            <Tooltip title={syncInfo.label}>
              <IconButton aria-label={syncInfo.label} onClick={() => user.mode === 'cloud' ? syncNow() : go('settings')} sx={{ display: { xs: 'none', sm: 'inline-flex' }, color: syncStatus === 'error' ? 'error.main' : 'text.secondary' }}>
                {syncInfo.icon}
              </IconButton>
            </Tooltip>
            <IconButton aria-label="Notifications" onClick={(e) => setNotifAnchor(e.currentTarget)}>
              <Badge badgeContent={reminders.length} color="primary"><NotificationsNone /></Badge>
            </IconButton>
            <IconButton aria-label="Toggle dark mode" onClick={() => setThemeMode(themeMode === 'dark' ? 'light' : 'dark')}>
              {themeMode === 'dark' ? <LightModeOutlined /> : <DarkModeOutlined />}
            </IconButton>
            {(lockConfig.pinHash || lockConfig.credentialId) && (
              <IconButton aria-label="Lock app" onClick={lockApp} sx={{ display: { xs: 'none', sm: 'inline-flex' } }}><LockOutlined /></IconButton>
            )}
          </Toolbar>
        </AppBar>

        {!online && (
          <Alert severity="warning" sx={{ borderRadius: 0 }}>
            You’re offline. You can keep working; your changes are saved on this device{user.mode === 'cloud' ? ' and will sync when you reconnect' : ''}.
          </Alert>
        )}
        {online && syncStatus === 'error' && (
          <Alert severity="error" sx={{ borderRadius: 0 }} action={<Button color="inherit" size="small" onClick={syncNow}>Retry</Button>}>
            Cloud sync failed: {app.syncError}. Your changes remain saved on this device.
          </Alert>
        )}

        <Box component="main" key={`${page}:${params.id || ''}`} sx={{
          flex: 1, width: '100%', maxWidth: 1440, mx: 'auto',
          px: { xs: 2, sm: 3, lg: 4 }, pt: { xs: 2.5, sm: 3.5 },
          pb: { xs: 'calc(150px + env(safe-area-inset-bottom))', sm: 12 },
          animation: 'fadeUp .25s ease',
        }}>
          {user.mode === 'cloud' && !data.settings.length ? (
            <Stack alignItems="center" spacing={2} sx={{ py: 10 }}>
              <CircularProgress />
              <Typography>Loading your salon from the cloud…</Typography>
            </Stack>
          ) : <Page />}
        </Box>
      </Box>

      <Fab
        color="primary" aria-label="Quick add"
        onClick={(e) => setFabAnchor(e.currentTarget)}
        sx={{ position: 'fixed', right: { xs: 18, sm: 32 }, bottom: { xs: 'calc(84px + env(safe-area-inset-bottom))', sm: 32 }, zIndex: 1100, width: 58, height: 58 }}
      >
        <AddIcon sx={{ fontSize: 30 }} />
      </Fab>
      <Menu
        anchorEl={fabAnchor} open={Boolean(fabAnchor)} onClose={() => setFabAnchor(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        slotProps={{ paper: { sx: { borderRadius: '16px', minWidth: 210, mt: -1 } } }}
      >
        {quick.map((q) => (
          <MenuItem key={q.type} onClick={() => { setFabAnchor(null); open(q.type); }} sx={{ minHeight: 48, gap: 1.5 }}>
            <ListItemIcon sx={{ color: 'primary.main' }}>{q.icon}</ListItemIcon>
            {q.label}
          </MenuItem>
        ))}
      </Menu>

      {!isDesktop && (
        <Box
          component="nav"
          aria-label="Main navigation"
          sx={{
            position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 1100,
            bgcolor: 'background.paper', borderTop: 1, borderColor: 'divider',
            boxShadow: '0 -6px 24px rgba(57,42,37,.06)',
            pb: 'env(safe-area-inset-bottom)',
            overflow: 'hidden',
          }}
        >
          <BottomNavigation
            showLabels
            value={mobileIds.includes(active) ? active : 'more'}
            onChange={(_, v) => v === 'more' ? setMoreOpen(true) : go(v)}
            sx={{
              bgcolor: 'transparent', height: 68, px: .5,
              '@media (max-height: 500px)': { height: 52 },
            }}
          >
            {[...NAV.filter((n) => mobileIds.includes(n.id)), { id: 'more', label: 'More', icon: <MoreHoriz /> }].map((n) => (
              <BottomNavigationAction
                key={n.id}
                value={n.id}
                label={n.label}
                icon={
                  <Box sx={{
                    display: 'grid', placeItems: 'center', width: 48, maxWidth: '100%', height: 29,
                    borderRadius: '999px',
                    '@media (max-height: 500px)': { height: 23 },
                    bgcolor: (n.id === 'more' ? !mobileIds.includes(active) : active === n.id) ? 'soft.main' : 'transparent',
                    transition: 'background-color .2s',
                  }}>
                    {n.icon}
                  </Box>
                }
                sx={{
                  minWidth: 0, flex: '1 1 0', px: .25,
                  '& .MuiBottomNavigationAction-label': { whiteSpace: 'nowrap', fontSize: { xs: 10.5 } },
                }}
              />
            ))}
          </BottomNavigation>
        </Box>
      )}

      <Drawer anchor="bottom" open={moreOpen} onClose={() => setMoreOpen(false)} slotProps={{ paper: { sx: { borderRadius: '24px 24px 0 0', pb: 'calc(16px + env(safe-area-inset-bottom))', maxHeight: '100dvh', overflow: 'hidden' } } }}>
        <FitNavigation fill={false}>
        <Box sx={{ width: 40, height: 4, flexShrink: 0, borderRadius: '4px', bgcolor: 'divider', mx: 'auto', mt: 1.25 }} />
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 3, py: 1.5 }}>
          <Typography variant="h6">More</Typography>
          <IconButton aria-label="Close menu" onClick={() => setMoreOpen(false)}><CloseIcon /></IconButton>
        </Stack>
        <Box sx={{
          display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1.25, px: 2, pb: 1,
          '@media (max-width: 359px)': { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: .75, px: 1.5 },
          '@media (max-height: 500px)': { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: .75 },
        }}>
          {NAV.filter((n) => !mobileIds.includes(n.id)).map((n) => (
            <Button
              key={n.id}
              variant="outlined"
              color={active === n.id ? 'primary' : 'inherit'}
              onClick={() => navigate(n.id)}
              startIcon={n.icon}
              sx={{
                minHeight: 64, justifyContent: 'flex-start', px: 1.5,
                borderColor: active === n.id ? 'primary.main' : 'divider',
                bgcolor: active === n.id ? 'soft.main' : 'background.paper',
                '@media (max-width: 359px)': {
                  flexDirection: 'column', justifyContent: 'center', minHeight: 72,
                  px: .5, fontSize: 11, textAlign: 'center', lineHeight: 1.2,
                  '& .MuiButton-startIcon': { m: 0, mb: .5 },
                },
                '@media (max-height: 500px)': { minHeight: 48 },
              }}
            >
              {n.label}
            </Button>
          ))}
        </Box>
        <Divider sx={{ my: 1 }} />
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 3, minHeight: 32 }}>
          <Typography variant="caption" color="text.secondary">{syncInfo.label}</Typography>
          {(lockConfig.pinHash || lockConfig.credentialId) && (
            <Button size="small" startIcon={<LockOutlined />} onClick={() => { setMoreOpen(false); lockApp(); }}>Lock</Button>
          )}
        </Stack>
        </FitNavigation>
      </Drawer>

      <Popover
        open={Boolean(notifAnchor)} anchorEl={notifAnchor} onClose={() => setNotifAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { width: 340, maxWidth: 'calc(100vw - 24px)', borderRadius: '16px', p: 1.5 } } }}
      >
        <Typography variant="h6" sx={{ px: 1, py: 0.5 }}>Reminders</Typography>
        {reminders.length ? (
          <List disablePadding>
            {reminders.map((a) => (
              <ListItemButton key={a.id} onClick={() => { setNotifAnchor(null); open('appointmentView', { id: a.id }); }}>
                <ListItemText
                  primary={clientName(data, a.clientId)}
                  secondary={`${app.date(a.date)} · ${app.time(a.time)} · ${appointmentTitle(data, a)}`}
                />
              </ListItemButton>
            ))}
          </List>
        ) : <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>No appointment reminders right now.</Typography>}
      </Popover>

      {searchOpen && <GlobalSearch onClose={() => setSearchOpen(false)} />}
    </Box>
  );
}

function PasswordRecovery({ onDone }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const save = async () => {
    try {
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        throw new Error('Use at least 8 characters, including a letter and a number.');
      }
      if (password !== confirm) throw new Error('The passwords do not match.');
      const { error: err } = await getSupabase().auth.updateUser({ password });
      if (err) throw err;
      onDone();
    } catch (e) { setError(e.message); }
  };
  return (
    <Dialog open fullWidth maxWidth="xs">
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="h5">Choose a new password</Typography>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="New password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <TextField label="Confirm new password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          <Button variant="contained" onClick={save}>Update password</Button>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}

export default function App() {
  const store = useStore();
  const mode = useThemeMode();
  const theme = useMemo(() => makeTheme(mode), [mode]);
  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    initialize();
    let subscription;
    // Subscribe after initialization creates the client; also create it now if configured.
    try {
      const sb = getSupabase();
      if (sb) {
        const { data } = sb.auth.onAuthStateChange((event) => {
          if (event === 'PASSWORD_RECOVERY') setRecovery(true);
        });
        subscription = data.subscription;
      }
    } catch (e) { console.error(e); }
    return () => subscription?.unsubscribe();
  }, []);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {!store.initialized ? (
        <Stack alignItems="center" justifyContent="center" sx={{ minHeight: '100dvh' }}><CircularProgress /></Stack>
      ) : !store.user ? (
        <Auth />
      ) : (
        <AppProvider renderModal={renderModal}>
          {store.locked ? <LockScreen user={store.user} /> : <Shell />}
          {recovery && <PasswordRecovery onDone={() => setRecovery(false)} />}
        </AppProvider>
      )}
      {recovery && !store.user && <PasswordRecovery onDone={() => setRecovery(false)} />}
    </ThemeProvider>
  );
}
