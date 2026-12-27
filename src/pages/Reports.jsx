import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Menu, MenuItem, Stack, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import DownloadOutlined from '@mui/icons-material/DownloadOutlined';
import TrendingUp from '@mui/icons-material/TrendingUp';
import TrendingDown from '@mui/icons-material/TrendingDown';
import VolunteerActivismOutlined from '@mui/icons-material/VolunteerActivismOutlined';
import {
  Bar, BarChart, CartesianGrid, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { useApp } from '../context.jsx';
import { Empty, Grid, PageHeader, Section, StatCard } from '../components/common.jsx';
import {
  Breakdown, PeriodFilter, ProfitBanner, pageSx, twoCols, useChartColors, usePeriod,
} from '../components/finance/shared.jsx';
import { buildReport, exportCSV, exportExcel, exportPDF, monthlyComparison } from '../lib/reports.js';
import { round, sum, today } from '../lib/utils.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function compact(n) {
  try {
    return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  } catch {
    return String(n);
  }
}

export default function Reports() {
  const app = useApp();
  const theme = useTheme();
  const colors = useChartColors();
  const period = usePeriod('monthly');
  const [anchor, setAnchor] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [comparisonYear, setComparisonYear] = useState(period.comparisonYear);

  useEffect(() => {
    setComparisonYear(period.comparisonYear);
  }, [period.comparisonYear]);

  const report = useMemo(
    () => period.error ? null : buildReport(app.data, period.start, period.end),
    [app.data, period.start, period.end, period.error],
  );
  const monthly = useMemo(
    () => monthlyComparison(app.data, comparisonYear),
    [app.data, comparisonYear],
  );

  const years = useMemo(() => {
    const set = new Set([Number(today().slice(0, 4)), comparisonYear, period.comparisonYear]);
    [...app.data.payments, ...app.data.expenses].forEach((x) => {
      const y = Number(String(x.date || '').slice(0, 4));
      if (y) set.add(y);
    });
    return [...set].sort((a, b) => b - a);
  }, [app.data, comparisonYear, period.comparisonYear]);

  const doExport = async (format) => {
    setAnchor(null);
    if (!report) return;
    setExporting(true);
    try {
      if (format === 'pdf') await exportPDF(report, app.settings);
      else if (format === 'xlsx') await exportExcel(report, app.settings);
      else exportCSV(report, app.settings);
      app.notify('Report downloaded');
    } catch (error) {
      app.notify(error.message || 'The report could not be exported. Please try again.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const tooltipProps = {
    contentStyle: {
      backgroundColor: theme.palette.background.paper,
      border: `1px solid ${theme.palette.divider}`,
      borderRadius: 12,
      color: theme.palette.text.primary,
    },
    labelStyle: { color: theme.palette.text.primary },
    itemStyle: { color: theme.palette.text.primary },
    formatter: (value) => app.money(value),
  };
  const axisTick = { fill: theme.palette.text.secondary, fontSize: 12 };

  const pie = report ? report.expensesByCategory.filter((e) => e.amount > 0).map((e, i) => ({
    ...e, fill: colors[i % colors.length], color: colors[i % colors.length],
  })) : [];

  const yearIncome = sum(monthly, (m) => m.income);
  const yearExpenses = sum(monthly, (m) => m.expenses);
  const hasMonthly = monthly.some((m) => m.income || m.expenses);

  return (
    <Box sx={pageSx}>
      <PageHeader
        title="Reports"
        subtitle="Understand your salon's finances, services, and clients."
        actions={(
          <>
            <Button
              variant="contained" startIcon={<DownloadOutlined />}
              disabled={!report || exporting}
              onClick={(e) => setAnchor(e.currentTarget)}
            >
              {exporting ? 'Exporting…' : 'Export report'}
            </Button>
            <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
              <MenuItem onClick={() => doExport('pdf')} sx={{ minHeight: 44 }}>Download PDF</MenuItem>
              <MenuItem onClick={() => doExport('xlsx')} sx={{ minHeight: 44 }}>Download Excel (.xlsx)</MenuItem>
              <MenuItem onClick={() => doExport('csv')} sx={{ minHeight: 44 }}>Download CSV</MenuItem>
            </Menu>
          </>
        )}
      />

      <Stack spacing={2.5}>
        <Section>
          <PeriodFilter period={period} />
          {report && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
              {app.date(report.start)} – {app.date(report.end)}
            </Typography>
          )}
        </Section>

        {report && (
          <>
            <Grid columns={twoCols}>
              <StatCard label="Total income" value={app.money(report.income)} color="success.main" icon={<TrendingUp />} hint="Including tips" />
              <StatCard label="Total expenses" value={app.money(report.expenses)} color="error.main" icon={<TrendingDown />} />
              <StatCard label="Tips" value={app.money(report.tips)} icon={<VolunteerActivismOutlined />} />
              <StatCard label="Average ticket" value={app.money(report.averageTicket)} hint="Per completed visit, after discounts, excluding tips" />
            </Grid>

            <ProfitBanner income={report.income} expenses={report.expenses} />

            <Grid columns={twoCols}>
              <StatCard label="Clients served" value={report.clientsServed} hint={plural(report.visits, 'completed visit')} />
              <StatCard label="New clients" value={report.newClients} hint="First visit during this period" />
              <StatCard label="Returning clients" value={report.returningClients} hint="Visited before this period" />
              <StatCard label="Discounts given" value={app.money(report.discounts)} hint="On completed visits in this period" />
            </Grid>

            {!report.incomeRows.length && !report.expenseRows.length && !report.visits && (
              <Alert severity="info">There are no transactions or completed visits in this period. Choose another period to see more activity.</Alert>
            )}

            <Section
              title="Monthly comparison"
              subtitle={`Income and expenses for the full year ${comparisonYear}`}
              action={(
                <TextField
                  select size="small" label="Year" value={comparisonYear}
                  onChange={(e) => setComparisonYear(Number(e.target.value))}
                  sx={{ width: 110, flexShrink: 0 }}
                >
                  {years.map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}
                </TextField>
              )}
            >
              {hasMonthly ? (
                <>
                  <Box sx={{ width: '100%', height: { xs: 280, sm: 340 } }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={monthly} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={theme.palette.divider} />
                        <XAxis dataKey="name" tick={axisTick} tickLine={false} axisLine={false} interval={0} tickFormatter={(v) => v} />
                        <YAxis tick={axisTick} tickLine={false} axisLine={false} width={48} tickFormatter={compact} />
                        <Tooltip {...tooltipProps} cursor={{ fill: theme.palette.soft.main }} />
                        <Legend wrapperStyle={{ color: theme.palette.text.primary }} />
                        <Bar dataKey="income" name="Income" fill={theme.palette.primary.main} radius={[4, 4, 0, 0]} />
                        <Bar dataKey="expenses" name="Expenses" fill={theme.palette.secondary.main} radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </Box>
                  <Box component="details" sx={{ mt: 2 }}>
                    <Box component="summary" sx={{ cursor: 'pointer', py: 1, fontWeight: 600 }}>View monthly figures</Box>
                    <TableContainer>
                      <Table size="small" sx={{ minWidth: 440 }}>
                        <TableHead>
                          <TableRow>
                            <TableCell>Month</TableCell>
                            <TableCell align="right">Income</TableCell>
                            <TableCell align="right">Expenses</TableCell>
                            <TableCell align="right">Profit / loss</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {monthly.map((m) => (
                            <TableRow key={m.month}>
                              <TableCell>{m.name}</TableCell>
                              <TableCell align="right">{app.money(m.income)}</TableCell>
                              <TableCell align="right">{app.money(m.expenses)}</TableCell>
                              <TableCell align="right" sx={{ color: m.profit < 0 ? 'error.main' : 'success.main' }}>{app.money(m.profit)}</TableCell>
                            </TableRow>
                          ))}
                          <TableRow>
                            <TableCell sx={{ fontWeight: 700 }}>Total</TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700 }}>{app.money(yearIncome)}</TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700 }}>{app.money(yearExpenses)}</TableCell>
                            <TableCell align="right" sx={{ fontWeight: 700, color: yearIncome - yearExpenses < 0 ? 'error.main' : 'success.main' }}>
                              {app.money(round(yearIncome - yearExpenses))}
                            </TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </Box>
                </>
              ) : <Empty title={`No financial activity in ${comparisonYear}`} />}
            </Section>

            <Grid columns={2}>
              <Section title="Income by category" subtitle="Income excluding tips">
                <Breakdown
                  items={report.incomeByCategory.map((c) => ({
                    ...c, detail: c.tip ? `Plus ${app.money(c.tip)} in tips` : '',
                  }))}
                  empty="No income for this period"
                />
              </Section>
              <Section title="Income by service" subtitle="Income excluding tips">
                <Breakdown
                  items={report.incomeByService.map((s) => ({
                    ...s, detail: `${s.category} · ${plural(s.count, 'service')} performed`,
                  }))}
                  limit={8}
                  empty="No service income for this period"
                />
              </Section>
            </Grid>

            <Grid columns={2}>
              <Section title="Expenses by category">
                {pie.length ? (
                  <Stack spacing={2}>
                    <Box sx={{ width: '100%', height: 270 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={pie} dataKey="amount" nameKey="name"
                            cx="50%" cy="50%" innerRadius="48%" outerRadius="80%"
                            paddingAngle={pie.length > 1 ? 2 : 0}
                            stroke={theme.palette.background.paper}
                          />
                          <Tooltip {...tooltipProps} />
                        </PieChart>
                      </ResponsiveContainer>
                    </Box>
                    <Stack spacing={1}>
                      {pie.map((e) => (
                        <Stack key={e.key} direction="row" alignItems="center" spacing={1.25}>
                          <Box sx={{ width: 12, height: 12, borderRadius: '50%', bgcolor: e.fill, flexShrink: 0 }} />
                          <Typography variant="body2" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{e.name}</Typography>
                          <Typography variant="body2" color="text.secondary">
                            {round((e.amount / report.expenses) * 100, 1)}%
                          </Typography>
                          <Typography variant="body2" fontWeight={600}>{app.money(e.amount)}</Typography>
                        </Stack>
                      ))}
                    </Stack>
                  </Stack>
                ) : <Empty title="No expenses for this period" />}
              </Section>

              <Section title="Best-selling services" subtitle="Ranked by number of completed services">
                <Breakdown
                  items={report.bestSelling.map((s) => ({
                    key: s.key, name: s.name, amount: s.count,
                    display: plural(s.count, 'service'),
                    detail: `${app.money(s.amount)} received, excluding tips`,
                  }))}
                  limit={8}
                  empty="No completed services for this period"
                />
              </Section>
            </Grid>

            <Grid columns={2}>
              <Section title="Top clients by spend" subtitle="Total payments received, including tips">
                <Breakdown
                  items={report.topClients.map((c) => ({ ...c, detail: plural(c.visits, 'visit') }))}
                  limit={8}
                  empty="No client payments for this period"
                  onClick={(c) => {
                    if (app.data.clients.some((client) => client.id === c.id)) app.go('client', { id: c.id });
                  }}
                />
              </Section>
              <Section title="Payment methods">
                <Breakdown
                  items={report.paymentMethods.map((m) => ({
                    ...m, detail: `${plural(m.count, 'payment')} received · ${app.money(m.expenses)} spent`,
                  }))}
                  empty="No transactions for this period"
                />
              </Section>
            </Grid>

            <Grid columns={2}>
              <Section
                title="Busiest days"
                subtitle={report.busiestDay ? `${report.busiestDay.name} is the busiest day, with ${plural(report.busiestDay.count, 'visit')}.` : 'Based on completed visits'}
              >
                <Breakdown
                  items={report.visits ? [...report.weekdays.slice(1), report.weekdays[0]].map((d) => ({
                    ...d, amount: d.count, display: plural(d.count, 'visit'),
                  })) : []}
                  empty="No completed visits for this period"
                />
              </Section>
              <Section
                title="Busiest times"
                subtitle={report.busiestHour ? `${app.time(report.busiestHour.name)} is the busiest starting hour, with ${plural(report.busiestHour.count, 'visit')}.` : 'Based on the starting time of completed visits'}
              >
                <Breakdown
                  items={report.hours.map((h) => ({
                    ...h, name: app.time(h.name), amount: h.count, display: plural(h.count, 'visit'),
                  }))}
                  empty="No completed visits for this period"
                />
              </Section>
            </Grid>

            <Typography variant="body2" color="text.secondary">
              Financial figures are based on payments received and expenses recorded during the selected period.
              Exports include the transaction details for your tax records.
            </Typography>
          </>
        )}
      </Stack>
    </Box>
  );
}
