import { createTheme, alpha } from '@mui/material/styles';

export function makeTheme(mode = 'light') {
  const dark = mode === 'dark';
  const palette = dark
    ? {
        primary: '#DDB09D',
        primaryDark: '#C99580',
        background: '#1D1817',
        paper: '#292220',
        text: '#F7EEE8',
        secondaryText: '#C2B1A8',
        divider: '#443833',
        soft: '#382C29',
      }
    : {
        primary: '#9B6252',
        primaryDark: '#7D493C',
        background: '#FAF6F1',
        paper: '#FFFFFF',
        text: '#382A25',
        secondaryText: '#75645B',
        divider: '#ECE1D8',
        soft: '#F5E7DF',
      };

  return createTheme({
    palette: {
      mode,
      primary: {
        main: palette.primary,
        dark: palette.primaryDark,
        light: dark ? '#EBC9BA' : '#D8AC9B',
        contrastText: dark ? '#281C18' : '#FFFFFF',
      },
      secondary: { main: dark ? '#D8C09A' : '#B08D57', contrastText: dark ? '#281C18' : '#FFFFFF' },
      background: { default: palette.background, paper: palette.paper },
      text: { primary: palette.text, secondary: palette.secondaryText },
      divider: palette.divider,
      success: { main: dark ? '#8CC5A0' : '#3D805C' },
      error: { main: dark ? '#F09A91' : '#BD514B' },
      warning: { main: dark ? '#E6BF7C' : '#A87527' },
      info: { main: dark ? '#A9C2D5' : '#577D98' },
      soft: { main: palette.soft },
    },
    shape: { borderRadius: 14 },
    typography: {
      fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      fontSize: 14,
      h1: { fontFamily: '"Playfair Display", Georgia, serif', fontWeight: 600 },
      h2: { fontFamily: '"Playfair Display", Georgia, serif', fontWeight: 600 },
      h3: { fontFamily: '"Playfair Display", Georgia, serif', fontWeight: 600 },
      h4: { fontFamily: '"Playfair Display", Georgia, serif', fontWeight: 600, letterSpacing: '-0.02em' },
      h5: { fontFamily: '"Playfair Display", Georgia, serif', fontWeight: 600 },
      h6: { fontFamily: '"Playfair Display", Georgia, serif', fontWeight: 600 },
      button: { textTransform: 'none', fontWeight: 600 },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: { WebkitTapHighlightColor: 'transparent' },
          '*': { boxSizing: 'border-box' },
          '@keyframes fadeUp': {
            from: { opacity: 0, transform: 'translateY(6px)' },
            to: { opacity: 1, transform: 'translateY(0)' },
          },
          '@media (prefers-reduced-motion: reduce)': {
            '*, *::before, *::after': {
              animationDuration: '0.01ms !important',
              transitionDuration: '0.01ms !important',
            },
          },
        },
      },
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: {
            borderRadius: 20,
            border: `1px solid ${palette.divider}`,
            boxShadow: dark ? '0 4px 20px rgba(0,0,0,.16)' : '0 6px 24px rgba(100,70,52,.055)',
            backgroundImage: 'none',
          },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            borderRadius: 12, minHeight: 44, paddingInline: 18,
            transition: 'background-color .18s ease, box-shadow .18s ease, transform .18s ease',
            '&:active': { transform: 'scale(.985)' },
            '&.Mui-focusVisible': { outline: `2px solid ${palette.primary}`, outlineOffset: 2 },
          },
          containedPrimary: {
            boxShadow: dark ? 'none' : '0 3px 10px rgba(155,98,82,.18)',
            '&:hover': { boxShadow: dark ? 'none' : '0 5px 14px rgba(155,98,82,.25)' },
          },
          outlinedInherit: { borderColor: palette.divider },
          sizeSmall: { minHeight: 36, paddingInline: 12 },
        },
      },
      MuiTabs: {
        defaultProps: { scrollButtons: false },
        styleOverrides: {
          root: {
            borderBottom: `1px solid ${palette.divider}`, minHeight: 46,
            '& .MuiTabs-scroller': { overflow: 'visible !important', margin: 0 },
            '& .MuiTabs-list, & .MuiTabs-flexContainer': { flexWrap: 'wrap', gap: 4, padding: '2px 0' },
            '& .MuiTabs-scrollButtons': { display: 'none' },
          },
          indicator: { display: 'none' },
        },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            textTransform: 'none', fontWeight: 600, minHeight: 40,
            '&.Mui-selected': {
              backgroundColor: palette.soft, color: palette.primary,
              '&:hover': { backgroundColor: palette.soft },
            },
          },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            borderRadius: 16, border: `1px solid ${palette.divider}`,
            boxShadow: '0 16px 40px rgba(48,32,25,.14)', backgroundImage: 'none',
          },
        },
      },
      MuiAlert: { styleOverrides: { root: { borderRadius: 12 } } },
      MuiBottomNavigationAction: {
        styleOverrides: {
          root: {
            padding: '6px 4px', color: palette.secondaryText,
            '& .MuiSvgIcon-root': { transition: 'transform .18s ease' },
            '&.Mui-selected': { color: palette.primary },
          },
          label: { fontSize: 11, fontWeight: 600, '&.Mui-selected': { fontSize: 11 } },
        },
      },
      MuiIconButton: {
        styleOverrides: { root: { minWidth: 40, minHeight: 40 } },
      },
      MuiTextField: {
        defaultProps: { fullWidth: true, size: 'small' },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            backgroundColor: dark ? 'rgba(255,255,255,.025)' : '#FFFEFC',
            '& .MuiOutlinedInput-notchedOutline': { borderColor: palette.divider },
            '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: palette.primary },
            '&.Mui-focused': { boxShadow: `0 0 0 3px ${alpha(palette.primary, .12)}` },
          },
          input: { fontSize: 16, '@media (min-width: 900px)': { fontSize: 14 } },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: { borderRadius: 22, backgroundImage: 'none' },
          paperFullScreen: { borderRadius: 0 },
        },
      },
      MuiChip: {
        styleOverrides: { root: { borderRadius: 8, fontWeight: 500 } },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            textTransform: 'none', fontWeight: 600, minHeight: 42,
            minWidth: 0, maxWidth: '100%', padding: '8px 14px',
            borderRadius: 10, whiteSpace: 'normal', lineHeight: 1.3,
            transition: 'background-color .18s ease, color .18s ease',
            '&:hover': { backgroundColor: alpha(palette.primary, .07) },
            '&.Mui-selected': { backgroundColor: palette.soft, color: palette.primary },
            '@media (max-width: 599.95px)': { padding: '7px 10px', fontSize: 12.5, minHeight: 40 },
          },
        },
      },
      MuiListItemButton: {
        styleOverrides: { root: { borderRadius: 12 } },
      },
      MuiTableCell: {
        styleOverrides: { root: { borderColor: palette.divider } },
      },
      MuiFab: {
        styleOverrides: {
          root: { boxShadow: `0 8px 24px ${alpha(palette.primary, 0.4)}` },
        },
      },
    },
  });
}
