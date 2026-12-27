import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Snackbar, Alert, Box,
} from '@mui/material';
import { useStore, getSettings, transact, undoChanges } from './lib/store.js';
import { formatDate, formatMoney, formatTime } from './lib/utils.js';

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

function parseHash() {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const [page, id] = path.split('/');
  const params = Object.fromEntries(new URLSearchParams(query));
  if (id) params.id = decodeURIComponent(id);
  return { page: page || 'dashboard', params };
}

export function AppProvider({ children, renderModal }) {
  const store = useStore();
  const [route, setRoute] = useState(parseHash);
  const [modals, setModals] = useState([]);
  const [toast, setToast] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const modalCounter = useRef(0);

  useEffect(() => {
    const listener = () => {
      setRoute(parseHash());
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    window.addEventListener('hashchange', listener);
    return () => window.removeEventListener('hashchange', listener);
  }, []);

  useEffect(() => {
    setModals([]);
  }, [store.user?.id]);

  const settings = useMemo(() => getSettings(store.data), [store.data]);

  const notify = useCallback((message, severity = 'success', action = null) => {
    setToast({ message, severity, action, key: Date.now() + Math.random() });
  }, []);

  const go = useCallback((page, params = {}) => {
    const { id, ...rest } = params;
    const query = new URLSearchParams(
      Object.entries(rest).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)]),
    ).toString();
    const hash = `#/${page}${id ? `/${encodeURIComponent(id)}` : ''}${query ? `?${query}` : ''}`;
    if (window.location.hash === hash) setRoute(parseHash());
    else window.location.hash = hash;
  }, []);

  const closeModal = useCallback((key) => {
    setModals((list) => key == null ? list.slice(0, -1) : list.filter((m) => m.key !== key));
  }, []);

  const open = useCallback((type, props = {}) => {
    modalCounter.current += 1;
    const key = modalCounter.current;
    setModals((list) => [...list, { key, type, props }]);
    return key;
  }, []);

  const closeAll = useCallback(() => setModals([]), []);

  const confirm = useCallback((options = {}) => new Promise((resolve) => {
    setConfirmation({
      title: options.title || 'Are you sure?',
      message: options.message || '',
      confirmText: options.confirmText || 'Confirm',
      danger: options.danger ?? false,
      resolve,
    });
  }), []);

  /**
   * Execute a data transaction and show feedback.
   * Returns the callback result, or false if the transaction failed.
   * Set throwError to let a form display the error inline.
   */
  const run = useCallback(async (callback, options = {}) => {
    try {
      const { result, changes } = await transact(callback);
      const message = options.message === undefined ? 'Changes saved' : options.message;
      if (message) {
        const undo = options.undo && changes.length ? (
          <Button
            color="inherit"
            size="small"
            onClick={async () => {
              setToast(null);
              try {
                await undoChanges(changes);
                notify('Change undone', 'info');
              } catch (error) {
                notify(error.message, 'error');
              }
            }}
          >
            Undo
          </Button>
        ) : null;
        notify(message, 'success', undo);
      }
      return result === undefined ? true : result;
    } catch (error) {
      if (options.throwError) throw error;
      notify(error.message || 'Something went wrong.', 'error');
      return false;
    }
  }, [notify]);

  /** Confirm a destructive action, then perform it with an undo option. */
  const remove = useCallback(async (callback, options = {}) => {
    const ok = await confirm({
      title: options.title || 'Delete this item?',
      message: options.message || 'This item will be deleted. You can undo this action immediately afterward.',
      confirmText: options.confirmText || 'Delete',
      danger: true,
    });
    if (!ok) return false;
    return run(callback, {
      message: options.success || 'Deleted',
      undo: true,
    });
  }, [confirm, run]);

  const value = useMemo(() => ({
    ...store,
    settings,
    ...route,
    go,
    open,
    closeAll,
    notify,
    confirm,
    run,
    remove,
    money: (n) => formatMoney(n, settings),
    date: (d) => formatDate(d, settings),
    time: (t) => formatTime(t, settings),
  }), [store, settings, route, go, open, closeAll, notify, confirm, run, remove]);

  const finishConfirm = (answer) => {
    confirmation?.resolve(answer);
    setConfirmation(null);
  };

  return (
    <AppContext.Provider value={value}>
      {children}
      {store.user && !store.locked && modals.map((m) => (
        <React.Fragment key={m.key}>
          {renderModal(m.type, { ...m.props, onClose: () => closeModal(m.key) })}
        </React.Fragment>
      ))}
      <Dialog open={Boolean(confirmation)} onClose={() => finishConfirm(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{confirmation?.title}</DialogTitle>
        <DialogContent>
          <DialogContentText>{confirmation?.message}</DialogContentText>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => finishConfirm(false)} color="inherit">Cancel</Button>
          <Button
            variant="contained"
            color={confirmation?.danger ? 'error' : 'primary'}
            onClick={() => finishConfirm(true)}
            autoFocus
          >
            {confirmation?.confirmText}
          </Button>
        </DialogActions>
      </Dialog>
      <Snackbar
        key={toast?.key}
        open={Boolean(toast)}
        autoHideDuration={toast?.action ? 8000 : 4000}
        onClose={(_, reason) => { if (reason !== 'clickaway') setToast(null); }}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ bottom: { xs: 88, md: 24 } }}
      >
        <Box>
          {toast && (
            <Alert
              severity={toast.severity}
              variant="filled"
              action={toast.action}
              onClose={toast.action ? undefined : () => setToast(null)}
              sx={{ alignItems: 'center', minWidth: { xs: 280, sm: 340 } }}
            >
              {toast.message}
            </Alert>
          )}
        </Box>
      </Snackbar>
    </AppContext.Provider>
  );
}
