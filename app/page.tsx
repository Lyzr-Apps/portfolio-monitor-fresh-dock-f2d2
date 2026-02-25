'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import {
  getScheduleLogs,
  pauseSchedule,
  resumeSchedule,
  updateScheduleMessage,
  triggerScheduleNow,
  cronToHuman,
  useScheduler,
} from '@/lib/scheduler'
import type { ExecutionLog } from '@/lib/scheduler'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Skeleton } from '@/components/ui/skeleton'
import {
  FiTrendingUp,
  FiTrendingDown,
  FiAlertTriangle,
  FiClock,
  FiMail,
  FiSettings,
  FiBarChart2,
  FiList,
  FiPlay,
  FiX,
  FiPlus,
  FiCheck,
  FiChevronRight,
  FiRefreshCw,
  FiActivity,
  FiTarget,
  FiShield,
  FiCalendar,
  FiZap,
} from 'react-icons/fi'
import { BiLineChart } from 'react-icons/bi'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MANAGER_AGENT_ID = '699f300df9710d9b70fb8398'
const INITIAL_SCHEDULE_ID = '699f3013399dfadeac399142'
const STORAGE_KEY = 'premarket_briefing_settings'
const DEFAULT_TICKERS = ['AAPL', 'TSLA', 'NVDA', 'MSFT']

const AGENTS = [
  { id: '699f300df9710d9b70fb8398', name: 'Pre-Market Briefing Manager', purpose: 'Coordinates all sub-agents' },
  { id: '699f2fe7daac44c8cf79133f', name: 'Market Data Agent', purpose: 'Price & technical data' },
  { id: '699f2fe7daac44c8cf791341', name: 'News Sentiment Agent', purpose: 'News & sentiment analysis' },
  { id: '699f2fe7b803405c3b940795', name: 'Analyst Ratings Agent', purpose: 'Analyst ratings & targets' },
  { id: '699f2ff92dab7a71fbe17ce5', name: 'Email Delivery Agent', purpose: 'Email delivery via Gmail' },
]

type Screen = 'dashboard' | 'settings' | 'history' | 'detail'

// ---------------------------------------------------------------------------
// Interfaces
// ---------------------------------------------------------------------------

interface BriefingSettings {
  tickers: string[]
  email: string
}

interface BriefingResult {
  briefing_status?: string
  tickers_analyzed?: string
  market_overview?: string
  risk_alerts?: string
  action_items?: string
  email_status?: string
  email_recipient?: string
  briefing_timestamp?: string
  per_ticker_summary?: string
}

interface TickerSummary {
  symbol?: string
  ticker?: string
  current_price?: string
  previous_close?: string
  overnight_change_pct?: string
  change_pct?: string
  premarket_price?: string
  volume_status?: string
  rsi_14?: string
  rsi?: string
  ma_50?: string
  ma_200?: string
  support_level?: string
  resistance_level?: string
  gap_alert?: string
  technical_outlook?: string
  sentiment?: string
  confidence_score?: string
  key_headlines?: string
  critical_events?: string
  news_summary?: string
  consensus_rating?: string
  consensus_price_target?: string
  price_target?: string
  analyst_count?: string
  recent_changes?: string
  notable_calls?: string
  sources?: string
  [key: string]: string | undefined
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function safeParseJSON(str: string | undefined | null): any {
  if (!str || typeof str !== 'string') return str ?? ''
  try {
    return JSON.parse(str)
  } catch {
    return str
  }
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return <h4 key={i} className="font-medium text-sm mt-3 mb-1 text-foreground">{line.slice(4)}</h4>
        if (line.startsWith('## '))
          return <h3 key={i} className="font-medium text-base mt-3 mb-1 text-foreground">{line.slice(3)}</h3>
        if (line.startsWith('# '))
          return <h2 key={i} className="font-medium text-lg mt-4 mb-2 text-foreground">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* '))
          return <li key={i} className="ml-4 list-disc text-sm text-muted-foreground">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line))
          return <li key={i} className="ml-4 list-decimal text-sm text-muted-foreground">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm text-muted-foreground">{formatInline(line)}</p>
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? <strong key={i} className="font-medium text-foreground">{part}</strong> : part
  )
}

function getSentimentColor(sentiment: string | undefined): string {
  if (!sentiment) return 'bg-muted text-muted-foreground'
  const s = sentiment.toLowerCase()
  if (s.includes('bullish') || s.includes('positive')) return 'bg-green-900/50 text-green-400 border border-green-700/50'
  if (s.includes('bearish') || s.includes('negative')) return 'bg-red-900/50 text-red-400 border border-red-700/50'
  return 'bg-muted text-muted-foreground border border-border'
}

function getChangeDirection(change: string | undefined): 'up' | 'down' | 'neutral' {
  if (!change) return 'neutral'
  const num = parseFloat(change.replace(/[^0-9.-]/g, ''))
  if (isNaN(num)) return 'neutral'
  if (num > 0) return 'up'
  if (num < 0) return 'down'
  return 'neutral'
}

function formatTimestamp(ts: string | undefined | null): string {
  if (!ts) return 'N/A'
  try {
    const d = new Date(ts)
    if (isNaN(d.getTime())) return ts
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
  } catch {
    return ts
  }
}

// ---------------------------------------------------------------------------
// Sample Data
// ---------------------------------------------------------------------------

const SAMPLE_BRIEFING: BriefingResult = {
  briefing_status: 'Completed Successfully',
  tickers_analyzed: 'AAPL, TSLA, NVDA, MSFT',
  market_overview: '## Pre-Market Overview\n\nU.S. equity futures are trading **mixed** ahead of the opening bell. S&P 500 futures are up +0.3%, while Nasdaq futures are flat. Key catalysts include **NVDA earnings beat** after hours and renewed **tariff concerns** weighing on industrials.\n\n- Treasury yields are steady at 4.25% on the 10-year\n- VIX is at 15.2, indicating low implied volatility\n- Pre-market volume is above average, driven by tech names',
  risk_alerts: JSON.stringify([
    { ticker: 'TSLA', alert: 'RSI at 72 - overbought territory. Watch for reversal.', severity: 'high' },
    { ticker: 'NVDA', alert: 'Gap up risk after earnings. Support at $850 may not hold on pullback.', severity: 'medium' },
    { ticker: 'AAPL', alert: 'EU regulatory hearing scheduled today. Potential headline risk.', severity: 'medium' },
  ]),
  action_items: JSON.stringify([
    'Monitor TSLA closely for mean-reversion setup given overbought RSI',
    'Consider trimming NVDA position into strength post-earnings gap',
    'Review AAPL position sizing ahead of EU regulatory news',
    'Check MSFT cloud revenue estimates before next week\'s report',
  ]),
  email_status: 'Delivered',
  email_recipient: 'trader@example.com',
  briefing_timestamp: '2026-02-25T12:00:00.000Z',
  per_ticker_summary: JSON.stringify([
    {
      symbol: 'AAPL',
      current_price: '$189.45',
      previous_close: '$188.20',
      overnight_change_pct: '+0.66%',
      premarket_price: '$189.80',
      volume_status: 'Normal',
      rsi_14: '55.3',
      ma_50: '$185.40',
      ma_200: '$178.90',
      support_level: '$186.00',
      resistance_level: '$192.50',
      gap_alert: 'None',
      technical_outlook: 'Neutral - Trading within range. Watch $192.50 resistance for breakout signal.',
      sentiment: 'Neutral',
      confidence_score: '0.65',
      key_headlines: 'Apple faces EU antitrust hearing; iPhone 16 demand steady in China',
      critical_events: 'EU Digital Markets Act hearing today at 10am ET',
      news_summary: 'Mixed signals for AAPL. Strong iPhone demand offsets regulatory overhang from EU proceedings.',
      consensus_rating: 'Overweight',
      consensus_price_target: '$210.00',
      analyst_count: '42',
      recent_changes: 'Morgan Stanley maintains Overweight, raises PT to $215',
      notable_calls: 'Barclays upgraded from Equal Weight to Overweight',
    },
    {
      symbol: 'TSLA',
      current_price: '$248.90',
      previous_close: '$245.10',
      overnight_change_pct: '+1.55%',
      premarket_price: '$250.20',
      volume_status: 'Above Average',
      rsi_14: '72.1',
      ma_50: '$232.50',
      ma_200: '$215.80',
      support_level: '$240.00',
      resistance_level: '$255.00',
      gap_alert: 'Gap up - watch for fill',
      technical_outlook: 'Bullish but overbought. RSI > 70 suggests caution. Support at $240.',
      sentiment: 'Bullish',
      confidence_score: '0.78',
      key_headlines: 'Tesla FSD v12.5 rollout accelerates; Cybertruck deliveries increase 40%',
      critical_events: 'Robotaxi event details expected this week',
      news_summary: 'Strong bullish momentum driven by FSD progress and Cybertruck ramp.',
      consensus_rating: 'Hold',
      consensus_price_target: '$230.00',
      analyst_count: '38',
      recent_changes: 'Wedbush raises PT from $300 to $350 (Bull case)',
      notable_calls: 'Goldman Sachs initiates with Neutral, PT $260',
    },
    {
      symbol: 'NVDA',
      current_price: '$875.50',
      previous_close: '$860.20',
      overnight_change_pct: '+1.78%',
      premarket_price: '$882.00',
      volume_status: 'Very High',
      rsi_14: '63.8',
      ma_50: '$820.00',
      ma_200: '$680.50',
      support_level: '$850.00',
      resistance_level: '$900.00',
      gap_alert: 'Earnings gap up',
      technical_outlook: 'Bullish. Post-earnings momentum strong. Next target $900.',
      sentiment: 'Bullish',
      confidence_score: '0.92',
      key_headlines: 'NVIDIA beats Q4 estimates, data center revenue up 409% YoY',
      critical_events: 'Post-earnings analyst day next month; Blackwell chip ramp',
      news_summary: 'Blowout earnings driven by AI infrastructure demand. Guidance above consensus.',
      consensus_rating: 'Strong Buy',
      consensus_price_target: '$950.00',
      analyst_count: '45',
      recent_changes: 'Bank of America raises PT from $925 to $1100',
      notable_calls: 'KeyBanc raises PT to $1200 - street high',
    },
    {
      symbol: 'MSFT',
      current_price: '$415.80',
      previous_close: '$414.50',
      overnight_change_pct: '+0.31%',
      premarket_price: '$416.10',
      volume_status: 'Normal',
      rsi_14: '48.2',
      ma_50: '$410.00',
      ma_200: '$380.20',
      support_level: '$408.00',
      resistance_level: '$420.00',
      gap_alert: 'None',
      technical_outlook: 'Neutral. Consolidating near all-time highs. Watch $420 breakout.',
      sentiment: 'Neutral',
      confidence_score: '0.60',
      key_headlines: 'Microsoft Copilot adoption growing; Azure AI revenue acceleration',
      critical_events: 'Build conference next month; Cloud earnings next week',
      news_summary: 'Steady outlook for MSFT. AI integration into enterprise products continues to drive growth narrative.',
      consensus_rating: 'Overweight',
      consensus_price_target: '$450.00',
      analyst_count: '40',
      recent_changes: 'Jefferies maintains Buy, PT $480',
      notable_calls: 'UBS raises PT from $420 to $460 on AI tailwinds',
    },
  ]),
}

const SAMPLE_LOGS: ExecutionLog[] = [
  {
    id: 'log-1', schedule_id: INITIAL_SCHEDULE_ID, agent_id: MANAGER_AGENT_ID, user_id: 'u1', session_id: 's1',
    executed_at: '2026-02-24T12:00:00.000Z', attempt: 1, max_attempts: 3, success: true,
    payload_message: 'Run pre-market briefing', response_status: 200, response_output: 'Briefing delivered successfully', error_message: null,
  },
  {
    id: 'log-2', schedule_id: INITIAL_SCHEDULE_ID, agent_id: MANAGER_AGENT_ID, user_id: 'u1', session_id: 's2',
    executed_at: '2026-02-21T12:00:00.000Z', attempt: 1, max_attempts: 3, success: true,
    payload_message: 'Run pre-market briefing', response_status: 200, response_output: 'Briefing delivered successfully', error_message: null,
  },
  {
    id: 'log-3', schedule_id: INITIAL_SCHEDULE_ID, agent_id: MANAGER_AGENT_ID, user_id: 'u1', session_id: 's3',
    executed_at: '2026-02-20T12:00:00.000Z', attempt: 1, max_attempts: 3, success: false,
    payload_message: 'Run pre-market briefing', response_status: 500, response_output: '', error_message: 'Timeout fetching market data',
  },
  {
    id: 'log-4', schedule_id: INITIAL_SCHEDULE_ID, agent_id: MANAGER_AGENT_ID, user_id: 'u1', session_id: 's4',
    executed_at: '2026-02-19T12:00:00.000Z', attempt: 1, max_attempts: 3, success: true,
    payload_message: 'Run pre-market briefing', response_status: 200, response_output: 'Briefing delivered successfully', error_message: null,
  },
  {
    id: 'log-5', schedule_id: INITIAL_SCHEDULE_ID, agent_id: MANAGER_AGENT_ID, user_id: 'u1', session_id: 's5',
    executed_at: '2026-02-18T12:00:00.000Z', attempt: 1, max_attempts: 3, success: true,
    payload_message: 'Run pre-market briefing', response_status: 200, response_output: 'Briefing delivered successfully', error_message: null,
  },
]

// ---------------------------------------------------------------------------
// ErrorBoundary
// ---------------------------------------------------------------------------

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-medium mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function MetricCard({ icon, label, value, accent }: { icon: React.ReactNode; label: string; value: string; accent?: boolean }) {
  return (
    <Card className="rounded-none border-border bg-card">
      <CardContent className="p-4">
        <div className="flex items-center gap-3">
          <div className={`p-2 ${accent ? 'text-primary' : 'text-muted-foreground'}`}>
            {icon}
          </div>
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-widest text-muted-foreground font-light">{label}</p>
            <p className={`text-lg font-medium tracking-wide ${accent ? 'text-primary' : 'text-foreground'}`}>{value}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function TickerCard({ ticker, data, onClick }: { ticker: string; data?: TickerSummary; onClick: () => void }) {
  const sentiment = data?.sentiment
  const change = data?.overnight_change_pct ?? data?.change_pct
  const dir = getChangeDirection(change)
  const price = data?.current_price

  return (
    <Card className="rounded-none border-border bg-card cursor-pointer transition-all duration-200 hover:border-primary/50 hover:shadow-lg hover:shadow-primary/5" onClick={onClick}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-lg font-medium tracking-wider text-foreground font-serif">{ticker}</span>
          {sentiment && (
            <span className={`text-xs px-2 py-0.5 ${getSentimentColor(sentiment)}`}>
              {sentiment}
            </span>
          )}
        </div>
        {price ? (
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">{price}</span>
            <div className="flex items-center gap-1">
              {dir === 'up' && <FiTrendingUp className="w-3.5 h-3.5 text-green-400" />}
              {dir === 'down' && <FiTrendingDown className="w-3.5 h-3.5 text-red-400" />}
              <span className={`text-sm font-medium ${dir === 'up' ? 'text-green-400' : dir === 'down' ? 'text-red-400' : 'text-muted-foreground'}`}>
                {change ?? '--'}
              </span>
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Awaiting data</p>
        )}
      </CardContent>
    </Card>
  )
}

function StatusMessage({ message, type }: { message: string; type: 'success' | 'error' | 'info' }) {
  if (!message) return null
  const colors = {
    success: 'border-green-700/50 bg-green-900/20 text-green-400',
    error: 'border-red-700/50 bg-red-900/20 text-red-400',
    info: 'border-primary/50 bg-primary/10 text-primary',
  }
  return (
    <div className={`border p-3 text-sm ${colors[type]}`}>
      {message}
    </div>
  )
}

function AgentStatusPanel({ activeAgentId }: { activeAgentId: string | null }) {
  return (
    <Card className="rounded-none border-border bg-card">
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-xs uppercase tracking-widest text-muted-foreground font-light">Agent Pipeline</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0">
        <div className="space-y-1.5">
          {AGENTS.map((agent) => (
            <div key={agent.id} className="flex items-center gap-2 text-xs">
              <div className={`w-1.5 h-1.5 flex-shrink-0 ${activeAgentId === agent.id ? 'bg-primary animate-pulse' : 'bg-muted-foreground/40'}`} style={{ borderRadius: '50%' }} />
              <span className={`${activeAgentId === agent.id ? 'text-primary font-medium' : 'text-muted-foreground'}`}>
                {agent.name}
              </span>
              <span className="text-muted-foreground/50 ml-auto text-xs hidden md:inline">{agent.purpose}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

function TickerDetailPanel({ data }: { data: TickerSummary }) {
  const symbol = data?.symbol ?? data?.ticker ?? 'Unknown'
  const change = data?.overnight_change_pct ?? data?.change_pct
  const dir = getChangeDirection(change)

  const headlines = safeParseJSON(data?.key_headlines)
  const headlineList = Array.isArray(headlines) ? headlines : (typeof headlines === 'string' && headlines ? headlines.split(';').map((h: string) => h.trim()).filter(Boolean) : [])

  const recentChanges = safeParseJSON(data?.recent_changes)
  const changesList = Array.isArray(recentChanges) ? recentChanges : (typeof recentChanges === 'string' && recentChanges ? recentChanges.split(';').map((c: string) => c.trim()).filter(Boolean) : [])

  const notableCalls = safeParseJSON(data?.notable_calls)
  const callsList = Array.isArray(notableCalls) ? notableCalls : (typeof notableCalls === 'string' && notableCalls ? notableCalls.split(';').map((c: string) => c.trim()).filter(Boolean) : [])

  return (
    <AccordionItem value={symbol} className="border-border">
      <AccordionTrigger className="px-4 py-3 hover:no-underline hover:bg-secondary/50">
        <div className="flex items-center gap-4 w-full">
          <span className="text-lg font-medium tracking-wider font-serif text-foreground">{symbol}</span>
          {data?.sentiment && (
            <span className={`text-xs px-2 py-0.5 ${getSentimentColor(data.sentiment)}`}>
              {data.sentiment}
            </span>
          )}
          <div className="flex items-center gap-1 ml-auto mr-4">
            {data?.current_price && <span className="text-sm text-muted-foreground">{data.current_price}</span>}
            {change && (
              <span className={`text-sm font-medium ml-2 ${dir === 'up' ? 'text-green-400' : dir === 'down' ? 'text-red-400' : 'text-muted-foreground'}`}>
                {dir === 'up' && '+'}{change}
              </span>
            )}
          </div>
        </div>
      </AccordionTrigger>
      <AccordionContent className="px-4 pb-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Price & Technical Data */}
          <div className="space-y-3">
            <h4 className="text-xs uppercase tracking-widest text-primary font-medium flex items-center gap-2">
              <FiBarChart2 className="w-3.5 h-3.5" /> Price & Technicals
            </h4>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="bg-secondary/50 p-2">
                <span className="text-muted-foreground text-xs block">Current</span>
                <span className="text-foreground font-medium">{data?.current_price ?? '--'}</span>
              </div>
              <div className="bg-secondary/50 p-2">
                <span className="text-muted-foreground text-xs block">Prev Close</span>
                <span className="text-foreground font-medium">{data?.previous_close ?? '--'}</span>
              </div>
              <div className="bg-secondary/50 p-2">
                <span className="text-muted-foreground text-xs block">Pre-Market</span>
                <span className="text-foreground font-medium">{data?.premarket_price ?? '--'}</span>
              </div>
              <div className="bg-secondary/50 p-2">
                <span className="text-muted-foreground text-xs block">Volume</span>
                <span className="text-foreground font-medium">{data?.volume_status ?? '--'}</span>
              </div>
              <div className="bg-secondary/50 p-2">
                <span className="text-muted-foreground text-xs block">RSI (14)</span>
                <span className="text-foreground font-medium">{data?.rsi_14 ?? data?.rsi ?? '--'}</span>
              </div>
              <div className="bg-secondary/50 p-2">
                <span className="text-muted-foreground text-xs block">MA 50</span>
                <span className="text-foreground font-medium">{data?.ma_50 ?? '--'}</span>
              </div>
              <div className="bg-secondary/50 p-2">
                <span className="text-muted-foreground text-xs block">MA 200</span>
                <span className="text-foreground font-medium">{data?.ma_200 ?? '--'}</span>
              </div>
              <div className="bg-secondary/50 p-2">
                <span className="text-muted-foreground text-xs block">Gap Alert</span>
                <span className="text-foreground font-medium">{data?.gap_alert ?? 'None'}</span>
              </div>
              <div className="bg-secondary/50 p-2">
                <span className="text-muted-foreground text-xs block">Support</span>
                <span className="text-foreground font-medium">{data?.support_level ?? '--'}</span>
              </div>
              <div className="bg-secondary/50 p-2">
                <span className="text-muted-foreground text-xs block">Resistance</span>
                <span className="text-foreground font-medium">{data?.resistance_level ?? '--'}</span>
              </div>
            </div>
            {data?.technical_outlook && (
              <div className="bg-secondary/30 p-3 border border-border">
                <span className="text-xs text-primary uppercase tracking-wider block mb-1">Technical Outlook</span>
                <p className="text-sm text-muted-foreground">{data.technical_outlook}</p>
              </div>
            )}
          </div>

          {/* News & Sentiment + Analyst */}
          <div className="space-y-3">
            <h4 className="text-xs uppercase tracking-widest text-primary font-medium flex items-center gap-2">
              <FiActivity className="w-3.5 h-3.5" /> News & Sentiment
            </h4>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="bg-secondary/50 p-2">
                <span className="text-muted-foreground text-xs block">Sentiment</span>
                <span className={`font-medium ${data?.sentiment?.toLowerCase().includes('bullish') ? 'text-green-400' : data?.sentiment?.toLowerCase().includes('bearish') ? 'text-red-400' : 'text-foreground'}`}>
                  {data?.sentiment ?? '--'}
                </span>
              </div>
              <div className="bg-secondary/50 p-2">
                <span className="text-muted-foreground text-xs block">Confidence</span>
                <span className="text-foreground font-medium">{data?.confidence_score ?? '--'}</span>
              </div>
            </div>

            {headlineList.length > 0 ? (
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground uppercase tracking-wider">Headlines</span>
                {headlineList.map((h: string, idx: number) => (
                  <p key={idx} className="text-sm text-muted-foreground pl-2 border-l border-primary/30">{typeof h === 'string' ? h : JSON.stringify(h)}</p>
                ))}
              </div>
            ) : typeof data?.key_headlines === 'string' && data.key_headlines ? (
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground uppercase tracking-wider">Headlines</span>
                <p className="text-sm text-muted-foreground pl-2 border-l border-primary/30">{data.key_headlines}</p>
              </div>
            ) : null}

            {data?.critical_events && (
              <div className="bg-primary/10 border border-primary/30 p-2">
                <span className="text-xs text-primary uppercase tracking-wider block mb-1">Critical Events</span>
                <p className="text-sm text-foreground">{data.critical_events}</p>
              </div>
            )}

            {data?.news_summary && (
              <div className="bg-secondary/30 p-2 border border-border">
                <span className="text-xs text-muted-foreground uppercase tracking-wider block mb-1">Summary</span>
                <p className="text-sm text-muted-foreground">{data.news_summary}</p>
              </div>
            )}

            <Separator className="bg-border" />

            <h4 className="text-xs uppercase tracking-widest text-primary font-medium flex items-center gap-2">
              <FiTarget className="w-3.5 h-3.5" /> Analyst Ratings
            </h4>
            <div className="grid grid-cols-3 gap-2 text-sm">
              <div className="bg-secondary/50 p-2">
                <span className="text-muted-foreground text-xs block">Rating</span>
                <span className="text-foreground font-medium">{data?.consensus_rating ?? '--'}</span>
              </div>
              <div className="bg-secondary/50 p-2">
                <span className="text-muted-foreground text-xs block">Target</span>
                <span className="text-primary font-medium">{data?.consensus_price_target ?? data?.price_target ?? '--'}</span>
              </div>
              <div className="bg-secondary/50 p-2">
                <span className="text-muted-foreground text-xs block">Analysts</span>
                <span className="text-foreground font-medium">{data?.analyst_count ?? '--'}</span>
              </div>
            </div>

            {changesList.length > 0 ? (
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground uppercase tracking-wider">Recent Changes</span>
                {changesList.map((c: string, idx: number) => (
                  <p key={idx} className="text-sm text-muted-foreground pl-2 border-l border-primary/30">{typeof c === 'string' ? c : JSON.stringify(c)}</p>
                ))}
              </div>
            ) : typeof data?.recent_changes === 'string' && data.recent_changes ? (
              <p className="text-sm text-muted-foreground pl-2 border-l border-primary/30">{data.recent_changes}</p>
            ) : null}

            {callsList.length > 0 ? (
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground uppercase tracking-wider">Notable Calls</span>
                {callsList.map((c: string, idx: number) => (
                  <p key={idx} className="text-sm text-muted-foreground pl-2 border-l border-green-700/50">{typeof c === 'string' ? c : JSON.stringify(c)}</p>
                ))}
              </div>
            ) : typeof data?.notable_calls === 'string' && data.notable_calls ? (
              <p className="text-sm text-muted-foreground pl-2 border-l border-green-700/50">{data.notable_calls}</p>
            ) : null}
          </div>
        </div>
      </AccordionContent>
    </AccordionItem>
  )
}

// ---------------------------------------------------------------------------
// Screen: Dashboard
// ---------------------------------------------------------------------------

function DashboardScreen({
  tickers,
  email,
  briefing,
  tickerSummaries,
  loading,
  onRunBriefing,
  onNavigate,
  schedule,
  sampleMode,
}: {
  tickers: string[]
  email: string
  briefing: BriefingResult | null
  tickerSummaries: TickerSummary[]
  loading: boolean
  onRunBriefing: () => void
  onNavigate: (screen: Screen) => void
  schedule: { is_active?: boolean; next_run_time?: string | null; last_run_at?: string | null } | null
  sampleMode: boolean
}) {
  const displayBriefing = sampleMode ? SAMPLE_BRIEFING : briefing
  const displaySummaries: TickerSummary[] = sampleMode
    ? (() => { const p = safeParseJSON(SAMPLE_BRIEFING.per_ticker_summary); return Array.isArray(p) ? p : [] })()
    : tickerSummaries

  const alerts = safeParseJSON(displayBriefing?.risk_alerts)
  const alertList = Array.isArray(alerts) ? alerts : (typeof alerts === 'string' && alerts ? [alerts] : [])

  const nextRun = schedule?.next_run_time ? formatTimestamp(schedule.next_run_time) : 'Not scheduled'
  const lastRun = displayBriefing?.briefing_timestamp
    ? formatTimestamp(displayBriefing.briefing_timestamp)
    : (schedule?.last_run_at ? formatTimestamp(schedule.last_run_at) : 'Never')

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-wider font-serif text-foreground">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1 font-light">Pre-market intelligence at a glance</p>
        </div>
        <Button
          onClick={onRunBriefing}
          disabled={loading || tickers.length === 0}
          className="rounded-none bg-primary text-primary-foreground hover:bg-primary/90 font-medium tracking-wider"
        >
          {loading ? (
            <><FiRefreshCw className="w-4 h-4 mr-2 animate-spin" /> Running...</>
          ) : (
            <><FiZap className="w-4 h-4 mr-2" /> Run Briefing Now</>
          )}
        </Button>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard icon={<BiLineChart className="w-5 h-5" />} label="Tickers" value={String(tickers.length)} accent />
        <MetricCard icon={<FiClock className="w-5 h-5" />} label="Last Briefing" value={lastRun} />
        <MetricCard icon={<FiCalendar className="w-5 h-5" />} label="Next Scheduled" value={nextRun} />
        <MetricCard icon={<FiAlertTriangle className="w-5 h-5" />} label="Alerts" value={String(alertList.length)} accent={alertList.length > 0} />
      </div>

      {/* Ticker Grid */}
      {tickers.length > 0 ? (
        <div>
          <h2 className="text-xs uppercase tracking-widest text-muted-foreground font-light mb-3">Portfolio Tickers</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {tickers.map((t) => {
              const d = displaySummaries.find((s: TickerSummary) => (s?.symbol ?? s?.ticker ?? '').toUpperCase() === t.toUpperCase())
              return <TickerCard key={t} ticker={t} data={d} onClick={() => onNavigate('detail')} />
            })}
          </div>
        </div>
      ) : (
        <Card className="rounded-none border-border bg-card">
          <CardContent className="p-8 text-center">
            <BiLineChart className="w-12 h-12 mx-auto text-muted-foreground/40 mb-3" />
            <h3 className="text-lg font-medium text-foreground mb-2">No tickers configured</h3>
            <p className="text-sm text-muted-foreground mb-4">Add your first tickers to start receiving pre-market intelligence briefings.</p>
            <Button onClick={() => onNavigate('settings')} className="rounded-none bg-primary text-primary-foreground hover:bg-primary/90">
              <FiSettings className="w-4 h-4 mr-2" /> Portfolio Settings
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Latest Briefing Preview */}
      {displayBriefing && (
        <div className="space-y-4">
          <h2 className="text-xs uppercase tracking-widest text-muted-foreground font-light">Latest Briefing</h2>

          {displayBriefing.market_overview && (
            <Card className="rounded-none border-border bg-card">
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-3">
                  <FiBarChart2 className="w-4 h-4 text-primary" />
                  <span className="text-xs uppercase tracking-widest text-primary font-medium">Market Overview</span>
                </div>
                {renderMarkdown(displayBriefing.market_overview)}
              </CardContent>
            </Card>
          )}

          {alertList.length > 0 && (
            <Card className="rounded-none border-primary/30 bg-card">
              <CardContent className="p-4">
                <div className="flex items-center gap-2 mb-3">
                  <FiAlertTriangle className="w-4 h-4 text-primary" />
                  <span className="text-xs uppercase tracking-widest text-primary font-medium">Risk Alerts</span>
                </div>
                <div className="space-y-2">
                  {alertList.map((alert: any, idx: number) => (
                    <div key={idx} className="bg-secondary/50 p-3 border-l-2 border-primary">
                      {typeof alert === 'string' ? (
                        <p className="text-sm text-muted-foreground">{alert}</p>
                      ) : (
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-sm font-medium text-foreground">{alert?.ticker ?? alert?.symbol ?? ''}</span>
                            {alert?.severity && (
                              <span className={`text-xs px-1.5 py-0.5 ${alert.severity === 'high' ? 'bg-red-900/50 text-red-400' : 'bg-primary/20 text-primary'}`}>
                                {alert.severity}
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground">{alert?.alert ?? alert?.message ?? JSON.stringify(alert)}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          <div className="flex items-center gap-3">
            <Button
              onClick={() => onNavigate('detail')}
              variant="outline"
              className="rounded-none border-primary/50 text-primary hover:bg-primary/10"
            >
              View Full Briefing <FiChevronRight className="w-4 h-4 ml-2" />
            </Button>
            {displayBriefing?.email_status && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <FiMail className="w-3.5 h-3.5" />
                <span>{displayBriefing.email_status}</span>
                {displayBriefing.email_recipient && (
                  <span className="text-muted-foreground/60">to {displayBriefing.email_recipient}</span>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Screen: Settings
// ---------------------------------------------------------------------------

function SettingsScreen({
  tickers,
  setTickers,
  email,
  setEmail,
  onSave,
  saving,
  statusMsg,
  statusType,
  schedule,
  scheduleLoading,
  onToggleSchedule,
  onTriggerNow,
}: {
  tickers: string[]
  setTickers: (t: string[]) => void
  email: string
  setEmail: (e: string) => void
  onSave: () => void
  saving: boolean
  statusMsg: string
  statusType: 'success' | 'error' | 'info'
  schedule: { is_active?: boolean; cron_expression?: string; next_run_time?: string | null } | null
  scheduleLoading: boolean
  onToggleSchedule: () => void
  onTriggerNow: () => void
}) {
  const [tickerInput, setTickerInput] = useState('')

  const addTicker = () => {
    const t = tickerInput.trim().toUpperCase()
    if (t && !tickers.includes(t)) {
      setTickers([...tickers, t])
    }
    setTickerInput('')
  }

  const removeTicker = (ticker: string) => {
    setTickers(tickers.filter((t) => t !== ticker))
  }

  const handleTickerKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      addTicker()
    }
  }

  const isEmailValid = email.includes('@') && email.includes('.')
  const scheduleIsActive = schedule?.is_active ?? false
  const cronExpression = schedule?.cron_expression ?? '0 12 * * 1-5'

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-medium tracking-wider font-serif text-foreground">Portfolio Settings</h1>
        <p className="text-sm text-muted-foreground mt-1 font-light">Configure your tickers, email delivery, and schedule</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Column: Tickers */}
        <Card className="rounded-none border-border bg-card">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-xs uppercase tracking-widest text-muted-foreground font-light">Portfolio Tickers</CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-2 space-y-4">
            <div className="flex gap-2">
              <Input
                placeholder="Enter ticker symbol..."
                value={tickerInput}
                onChange={(e) => setTickerInput(e.target.value)}
                onKeyDown={handleTickerKeyDown}
                className="rounded-none bg-input border-border text-foreground placeholder:text-muted-foreground/50"
              />
              <Button onClick={addTicker} className="rounded-none bg-primary text-primary-foreground hover:bg-primary/90 px-4">
                <FiPlus className="w-4 h-4" />
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {tickers.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 px-3 py-1 border border-primary/50 bg-primary/10 text-primary text-sm tracking-wider">
                  {t}
                  <button onClick={() => removeTicker(t)} className="ml-1 hover:text-foreground transition-colors">
                    <FiX className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
            {tickers.length === 0 && (
              <p className="text-sm text-muted-foreground/60">No tickers added. Type a symbol and press Enter.</p>
            )}
          </CardContent>
        </Card>

        {/* Right Column: Email & Schedule */}
        <div className="space-y-4">
          <Card className="rounded-none border-border bg-card">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-xs uppercase tracking-widest text-muted-foreground font-light">Email Delivery</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-3">
              <div>
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">Recipient Email</Label>
                <Input
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="rounded-none bg-input border-border text-foreground placeholder:text-muted-foreground/50 mt-1"
                />
              </div>
              {email && !isEmailValid && (
                <p className="text-xs text-red-400">Please enter a valid email address</p>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-none border-border bg-card">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-xs uppercase tracking-widest text-muted-foreground font-light">Schedule</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-2 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-foreground">{cronToHuman(cronExpression)}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">America/New_York timezone</p>
                </div>
                <span className={`text-xs px-2 py-0.5 ${scheduleIsActive ? 'bg-green-900/50 text-green-400 border border-green-700/50' : 'bg-muted text-muted-foreground border border-border'}`}>
                  {scheduleIsActive ? 'Active' : 'Paused'}
                </span>
              </div>

              {/* Weekday indicators */}
              <div className="flex gap-2">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, idx) => (
                  <div
                    key={day}
                    className={`text-xs px-2 py-1 text-center flex-1 ${idx < 5 ? 'bg-primary/20 text-primary border border-primary/30' : 'bg-secondary text-muted-foreground border border-border'}`}
                  >
                    {day}
                  </div>
                ))}
              </div>

              {/* Toggle */}
              <div className="flex items-center justify-between border border-border p-3 bg-secondary/30">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {scheduleIsActive ? 'Schedule Active' : 'Activate Schedule'}
                  </p>
                  {!isEmailValid && !scheduleIsActive && (
                    <p className="text-xs text-primary mt-0.5">Save your email address before activating</p>
                  )}
                </div>
                <Switch
                  checked={scheduleIsActive}
                  onCheckedChange={onToggleSchedule}
                  disabled={scheduleLoading || (!isEmailValid && !scheduleIsActive)}
                  className="data-[state=checked]:bg-primary"
                />
              </div>

              {schedule?.next_run_time && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <FiClock className="w-3.5 h-3.5" />
                  <span>Next run: {formatTimestamp(schedule.next_run_time)}</span>
                </div>
              )}

              <Button
                onClick={onTriggerNow}
                variant="outline"
                disabled={scheduleLoading}
                className="rounded-none border-primary/50 text-primary hover:bg-primary/10 w-full"
              >
                <FiPlay className="w-4 h-4 mr-2" /> Trigger Now
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Save */}
      <div className="space-y-3">
        <div className="flex items-center gap-4">
          <Button
            onClick={onSave}
            disabled={saving || tickers.length === 0}
            className="rounded-none bg-primary text-primary-foreground hover:bg-primary/90 font-medium tracking-wider px-8"
          >
            {saving ? (
              <><FiRefreshCw className="w-4 h-4 mr-2 animate-spin" /> Saving...</>
            ) : (
              <><FiCheck className="w-4 h-4 mr-2" /> Save Settings</>
            )}
          </Button>
        </div>
        {statusMsg && <StatusMessage message={statusMsg} type={statusType} />}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Screen: History
// ---------------------------------------------------------------------------

function HistoryScreen({
  executionLogs,
  manualBriefings,
  loading,
  onViewDetail,
  sampleMode,
}: {
  executionLogs: ExecutionLog[]
  manualBriefings: { timestamp: string; result: BriefingResult }[]
  loading: boolean
  onViewDetail: (briefing: BriefingResult) => void
  sampleMode: boolean
}) {
  const displayLogs = sampleMode ? SAMPLE_LOGS : executionLogs

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-medium tracking-wider font-serif text-foreground">Briefing History</h1>
        <p className="text-sm text-muted-foreground mt-1 font-light">Browse past scheduled and manual briefings</p>
      </div>

      {/* Manual Briefings */}
      {Array.isArray(manualBriefings) && manualBriefings.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-xs uppercase tracking-widest text-primary font-medium">Manual Briefings</h2>
          {manualBriefings.map((b, idx) => (
            <Card
              key={idx}
              className="rounded-none border-border bg-card cursor-pointer hover:border-primary/50 transition-colors"
              onClick={() => onViewDetail(b.result)}
            >
              <CardContent className="p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-2 h-2 bg-green-400" style={{ borderRadius: '50%' }} />
                  <div>
                    <p className="text-sm font-medium text-foreground">{formatTimestamp(b.timestamp)}</p>
                    <p className="text-xs text-muted-foreground">
                      {b.result?.tickers_analyzed ?? 'Manual run'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="rounded-none border-green-700/50 text-green-400 text-xs">Success</Badge>
                  <FiChevronRight className="w-4 h-4 text-muted-foreground" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Scheduled Execution Logs */}
      <div className="space-y-3">
        <h2 className="text-xs uppercase tracking-widest text-muted-foreground font-light">Scheduled Executions</h2>
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full rounded-none" />
            ))}
          </div>
        ) : displayLogs.length > 0 ? (
          <div className="space-y-2">
            {displayLogs.map((log) => (
              <Card key={log.id} className="rounded-none border-border bg-card">
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`w-2 h-2 ${log.success ? 'bg-green-400' : 'bg-red-400'}`} style={{ borderRadius: '50%' }} />
                    <div>
                      <p className="text-sm font-medium text-foreground">{formatTimestamp(log.executed_at)}</p>
                      <p className="text-xs text-muted-foreground">
                        {log.success ? (log.response_output || 'Completed successfully') : (log.error_message || 'Execution failed')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="outline"
                      className={`rounded-none text-xs ${log.success ? 'border-green-700/50 text-green-400' : 'border-red-700/50 text-red-400'}`}
                    >
                      {log.success ? 'Success' : 'Failed'}
                    </Badge>
                    <span className="text-xs text-muted-foreground">Attempt {log.attempt}/{log.max_attempts}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Card className="rounded-none border-border bg-card">
            <CardContent className="p-8 text-center">
              <FiClock className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
              <p className="text-sm text-muted-foreground">No execution history yet. Activate the schedule or run a manual briefing.</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Screen: Briefing Detail
// ---------------------------------------------------------------------------

function DetailScreen({
  briefing,
  tickerSummaries,
  sampleMode,
}: {
  briefing: BriefingResult | null
  tickerSummaries: TickerSummary[]
  sampleMode: boolean
}) {
  const displayBriefing = sampleMode ? SAMPLE_BRIEFING : briefing
  const displaySummaries: TickerSummary[] = sampleMode
    ? (() => { const p = safeParseJSON(SAMPLE_BRIEFING.per_ticker_summary); return Array.isArray(p) ? p : [] })()
    : tickerSummaries

  if (!displayBriefing) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-medium tracking-wider font-serif text-foreground">Briefing Detail</h1>
        <Card className="rounded-none border-border bg-card">
          <CardContent className="p-8 text-center">
            <FiBarChart2 className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
            <p className="text-sm text-muted-foreground">No briefing data available. Run a briefing first or enable sample data.</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  const alerts = safeParseJSON(displayBriefing.risk_alerts)
  const alertList = Array.isArray(alerts) ? alerts : (typeof alerts === 'string' && alerts ? [alerts] : [])

  const actions = safeParseJSON(displayBriefing.action_items)
  const actionList = Array.isArray(actions) ? actions : (typeof actions === 'string' && actions ? [actions] : [])

  return (
    <ScrollArea className="h-[calc(100vh-120px)]">
      <div className="space-y-6 pr-4">
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-medium tracking-wider font-serif text-foreground">Briefing Detail</h1>
            {displayBriefing.tickers_analyzed && (
              <p className="text-sm text-muted-foreground mt-1 font-light">Tickers: {displayBriefing.tickers_analyzed}</p>
            )}
          </div>
          <div className="text-right">
            {displayBriefing.briefing_timestamp && (
              <p className="text-sm text-muted-foreground">{formatTimestamp(displayBriefing.briefing_timestamp)}</p>
            )}
            {displayBriefing.briefing_status && (
              <Badge variant="outline" className="rounded-none border-green-700/50 text-green-400 text-xs mt-1">
                {displayBriefing.briefing_status}
              </Badge>
            )}
          </div>
        </div>

        {/* Market Overview */}
        {displayBriefing.market_overview && (
          <Card className="rounded-none border-primary/30 bg-card">
            <CardContent className="p-6">
              <div className="flex items-center gap-2 mb-4">
                <FiBarChart2 className="w-4 h-4 text-primary" />
                <span className="text-xs uppercase tracking-widest text-primary font-medium">Market Overview</span>
              </div>
              {renderMarkdown(displayBriefing.market_overview)}
            </CardContent>
          </Card>
        )}

        {/* Per-Ticker Breakdown */}
        {displaySummaries.length > 0 && (
          <div>
            <h2 className="text-xs uppercase tracking-widest text-muted-foreground font-light mb-3">Ticker Breakdown</h2>
            <Card className="rounded-none border-border bg-card">
              <Accordion type="multiple" className="w-full">
                {displaySummaries.map((ticker: TickerSummary, idx: number) => (
                  <TickerDetailPanel key={ticker?.symbol ?? ticker?.ticker ?? String(idx)} data={ticker} />
                ))}
              </Accordion>
            </Card>
          </div>
        )}

        {/* Risk Alerts */}
        {alertList.length > 0 && (
          <Card className="rounded-none border-primary/30 bg-card">
            <CardContent className="p-6">
              <div className="flex items-center gap-2 mb-4">
                <FiShield className="w-4 h-4 text-primary" />
                <span className="text-xs uppercase tracking-widest text-primary font-medium">Risk Alerts</span>
              </div>
              <div className="space-y-3">
                {alertList.map((alert: any, idx: number) => (
                  <div key={idx} className="bg-secondary/50 p-3 border-l-2 border-primary">
                    {typeof alert === 'string' ? (
                      <p className="text-sm text-muted-foreground">{alert}</p>
                    ) : (
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-sm font-medium text-foreground">{alert?.ticker ?? alert?.symbol ?? ''}</span>
                          {alert?.severity && (
                            <span className={`text-xs px-1.5 py-0.5 ${alert.severity === 'high' ? 'bg-red-900/50 text-red-400 border border-red-700/50' : 'bg-primary/20 text-primary border border-primary/30'}`}>
                              {alert.severity}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground">{alert?.alert ?? alert?.message ?? JSON.stringify(alert)}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Action Items */}
        {actionList.length > 0 && (
          <Card className="rounded-none border-border bg-card">
            <CardContent className="p-6">
              <div className="flex items-center gap-2 mb-4">
                <FiTarget className="w-4 h-4 text-primary" />
                <span className="text-xs uppercase tracking-widest text-primary font-medium">Action Items</span>
              </div>
              <div className="space-y-2">
                {actionList.map((action: any, idx: number) => (
                  <div key={idx} className="flex items-start gap-3 p-2 bg-secondary/30">
                    <span className="text-primary text-sm mt-0.5 font-medium">{idx + 1}.</span>
                    <p className="text-sm text-muted-foreground">{typeof action === 'string' ? action : JSON.stringify(action)}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Email Delivery Status */}
        {(displayBriefing.email_status || displayBriefing.email_recipient) && (
          <Card className="rounded-none border-border bg-card">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-3">
                <FiMail className="w-4 h-4 text-primary" />
                <span className="text-xs uppercase tracking-widest text-primary font-medium">Email Delivery</span>
              </div>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-muted-foreground text-xs block">Status</span>
                  <span className="text-foreground font-medium">{displayBriefing.email_status ?? '--'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block">Recipient</span>
                  <span className="text-foreground font-medium">{displayBriefing.email_recipient ?? '--'}</span>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="h-8" />
      </div>
    </ScrollArea>
  )
}

// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------

export default function Page() {
  // Navigation
  const [activeScreen, setActiveScreen] = useState<Screen>('dashboard')
  const [sampleMode, setSampleMode] = useState(false)

  // Settings
  const [tickers, setTickers] = useState<string[]>(DEFAULT_TICKERS)
  const [email, setEmail] = useState('')
  const [currentScheduleId, setCurrentScheduleId] = useState(INITIAL_SCHEDULE_ID)

  // Briefing data
  const [briefing, setBriefing] = useState<BriefingResult | null>(null)
  const [tickerSummaries, setTickerSummaries] = useState<TickerSummary[]>([])
  const [manualBriefings, setManualBriefings] = useState<{ timestamp: string; result: BriefingResult }[]>([])

  // Loading/status
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const [statusType, setStatusType] = useState<'success' | 'error' | 'info'>('info')
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  // Schedule
  const { schedules, loading: scheduleLoading, fetchSchedules } = useScheduler()
  const [executionLogs, setExecutionLogs] = useState<ExecutionLog[]>([])
  const [logsLoading, setLogsLoading] = useState(false)

  const currentSchedule = schedules.find((s) => s.id === currentScheduleId) ?? (schedules.length > 0 ? schedules[0] : null)

  // Load settings from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const settings = JSON.parse(saved) as BriefingSettings
        if (Array.isArray(settings?.tickers) && settings.tickers.length > 0) {
          setTickers(settings.tickers)
        }
        if (settings?.email) {
          setEmail(settings.email)
        }
      }
    } catch {
      // ignore parse errors
    }
  }, [])

  // Load schedules on mount
  useEffect(() => {
    fetchSchedules({ agentId: MANAGER_AGENT_ID })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Load execution logs
  const loadLogs = useCallback(async () => {
    setLogsLoading(true)
    try {
      const result = await getScheduleLogs(currentScheduleId, { limit: 20 })
      if (result.success) {
        setExecutionLogs(result.executions)
      }
    } catch {
      // ignore
    }
    setLogsLoading(false)
  }, [currentScheduleId])

  useEffect(() => {
    loadLogs()
  }, [loadLogs])

  // Run briefing manually
  const handleRunBriefing = async () => {
    if (tickers.length === 0) return
    setLoading(true)
    setActiveAgentId(MANAGER_AGENT_ID)
    setStatusMsg('')
    try {
      const message = email
        ? `Run the pre-market intelligence briefing for portfolio tickers: ${tickers.join(', ')}. Send the briefing email to ${email}.`
        : `Run the pre-market intelligence briefing for portfolio tickers: ${tickers.join(', ')}.`
      const result = await callAIAgent(message, MANAGER_AGENT_ID)
      if (result?.success) {
        const data = result?.response?.result as BriefingResult | undefined
        if (data) {
          setBriefing(data)
          const parsed = safeParseJSON(data.per_ticker_summary)
          if (Array.isArray(parsed)) {
            setTickerSummaries(parsed)
          }
          setManualBriefings((prev) => [
            { timestamp: data.briefing_timestamp ?? new Date().toISOString(), result: data },
            ...prev,
          ])
        }
        setStatusMsg('Briefing completed successfully')
        setStatusType('success')
      } else {
        setStatusMsg(result?.error ?? 'Failed to run briefing')
        setStatusType('error')
      }
    } catch (err: any) {
      setStatusMsg(err?.message ?? 'An error occurred')
      setStatusType('error')
    }
    setActiveAgentId(null)
    setLoading(false)
  }

  // Save settings
  const handleSave = async () => {
    setSaving(true)
    setStatusMsg('')
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ tickers, email } as BriefingSettings))

      if (email && email.includes('@')) {
        const newMessage = `Run the pre-market intelligence briefing for portfolio tickers: ${tickers.join(', ')}. Send the briefing email to ${email}.`
        const result = await updateScheduleMessage(currentScheduleId, newMessage)
        if (result.success && result.newScheduleId) {
          setCurrentScheduleId(result.newScheduleId)
          await fetchSchedules({ agentId: MANAGER_AGENT_ID })
          setStatusMsg('Settings saved and schedule updated')
          setStatusType('success')
        } else if (!result.success) {
          setStatusMsg(`Settings saved locally. Schedule update: ${result.error ?? 'failed'}`)
          setStatusType('info')
          setSaving(false)
          return
        }
      } else {
        setStatusMsg('Settings saved successfully')
        setStatusType('success')
      }
    } catch (err: any) {
      setStatusMsg(err?.message ?? 'Failed to save settings')
      setStatusType('error')
    }
    setSaving(false)
  }

  // Toggle schedule
  const handleToggleSchedule = async () => {
    const isEmailValid = email.includes('@') && email.includes('.')
    if (!isEmailValid && !currentSchedule?.is_active) {
      setStatusMsg('Save your email address before activating the schedule')
      setStatusType('info')
      return
    }
    try {
      if (currentSchedule?.is_active) {
        await pauseSchedule(currentScheduleId)
      } else {
        await resumeSchedule(currentScheduleId)
      }
      await fetchSchedules({ agentId: MANAGER_AGENT_ID })
    } catch (err: any) {
      setStatusMsg(err?.message ?? 'Failed to toggle schedule')
      setStatusType('error')
    }
  }

  // Trigger now
  const handleTriggerNow = async () => {
    try {
      const result = await triggerScheduleNow(currentScheduleId)
      if (result.success) {
        setStatusMsg('Schedule triggered. Briefing will be delivered shortly.')
        setStatusType('success')
      } else {
        setStatusMsg(result.error ?? 'Failed to trigger schedule')
        setStatusType('error')
      }
    } catch (err: any) {
      setStatusMsg(err?.message ?? 'Failed to trigger schedule')
      setStatusType('error')
    }
  }

  // Navigate to detail with briefing
  const handleViewDetailFromHistory = (result: BriefingResult) => {
    setBriefing(result)
    const parsed = safeParseJSON(result?.per_ticker_summary)
    if (Array.isArray(parsed)) {
      setTickerSummaries(parsed)
    }
    setActiveScreen('detail')
  }

  const navItems: { key: Screen; label: string; icon: React.ReactNode }[] = [
    { key: 'dashboard', label: 'Dashboard', icon: <FiBarChart2 className="w-4 h-4" /> },
    { key: 'settings', label: 'Settings', icon: <FiSettings className="w-4 h-4" /> },
    { key: 'history', label: 'History', icon: <FiList className="w-4 h-4" /> },
    { key: 'detail', label: 'Briefing', icon: <FiActivity className="w-4 h-4" /> },
  ]

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground flex">
        {/* Sidebar */}
        <aside className="w-56 min-h-screen border-r border-border bg-card flex flex-col flex-shrink-0">
          {/* Brand */}
          <div className="p-6 border-b border-border">
            <div className="flex items-center gap-2">
              <BiLineChart className="w-6 h-6 text-primary" />
              <div>
                <h1 className="text-sm font-medium tracking-widest text-foreground font-serif uppercase">Pre-Market</h1>
                <p className="text-xs text-primary tracking-wider font-light">Intelligence</p>
              </div>
            </div>
          </div>

          {/* Navigation */}
          <nav className="flex-1 p-3 space-y-1">
            {navItems.map((item) => (
              <button
                key={item.key}
                onClick={() => setActiveScreen(item.key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm tracking-wider transition-colors ${activeScreen === item.key ? 'bg-primary/15 text-primary border-l-2 border-primary' : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50 border-l-2 border-transparent'}`}
              >
                {item.icon}
                <span className="font-light">{item.label}</span>
              </button>
            ))}
          </nav>

          {/* Sample Data Toggle */}
          <div className="p-4 border-t border-border">
            <div className="flex items-center justify-between">
              <Label className="text-xs text-muted-foreground uppercase tracking-wider">Sample Data</Label>
              <Switch
                checked={sampleMode}
                onCheckedChange={setSampleMode}
                className="data-[state=checked]:bg-primary"
              />
            </div>
          </div>

          {/* Schedule Status Indicator */}
          <div className="p-4 border-t border-border">
            <div className="flex items-center gap-2 text-xs">
              <div className={`w-2 h-2 ${currentSchedule?.is_active ? 'bg-green-400' : 'bg-muted-foreground/40'}`} style={{ borderRadius: '50%' }} />
              <span className="text-muted-foreground">
                Schedule: {currentSchedule?.is_active ? 'Active' : 'Paused'}
              </span>
            </div>
            {currentSchedule?.is_active && currentSchedule?.next_run_time && (
              <p className="text-xs text-muted-foreground/60 mt-1 pl-4">
                Next: {formatTimestamp(currentSchedule.next_run_time)}
              </p>
            )}
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-h-screen overflow-y-auto">
          <div className="p-6 lg:p-8 max-w-5xl">
            {/* Global status for dashboard */}
            {statusMsg && activeScreen === 'dashboard' && (
              <div className="mb-4">
                <StatusMessage message={statusMsg} type={statusType} />
              </div>
            )}

            {activeScreen === 'dashboard' && (
              <DashboardScreen
                tickers={tickers}
                email={email}
                briefing={briefing}
                tickerSummaries={tickerSummaries}
                loading={loading}
                onRunBriefing={handleRunBriefing}
                onNavigate={setActiveScreen}
                schedule={currentSchedule}
                sampleMode={sampleMode}
              />
            )}

            {activeScreen === 'settings' && (
              <SettingsScreen
                tickers={tickers}
                setTickers={setTickers}
                email={email}
                setEmail={setEmail}
                onSave={handleSave}
                saving={saving}
                statusMsg={statusMsg}
                statusType={statusType}
                schedule={currentSchedule}
                scheduleLoading={scheduleLoading}
                onToggleSchedule={handleToggleSchedule}
                onTriggerNow={handleTriggerNow}
              />
            )}

            {activeScreen === 'history' && (
              <HistoryScreen
                executionLogs={executionLogs}
                manualBriefings={manualBriefings}
                loading={logsLoading}
                onViewDetail={handleViewDetailFromHistory}
                sampleMode={sampleMode}
              />
            )}

            {activeScreen === 'detail' && (
              <DetailScreen
                briefing={briefing}
                tickerSummaries={tickerSummaries}
                sampleMode={sampleMode}
              />
            )}

            {/* Agent Status Panel */}
            <div className="mt-8">
              <AgentStatusPanel activeAgentId={activeAgentId} />
            </div>
          </div>
        </main>
      </div>
    </ErrorBoundary>
  )
}
