'use client'

import { useEffect, useRef, useState } from 'react'

const BINANCE_WS_BASE = 'wss://stream.binance.com:9443/stream'

export const useCoinGeckoWebSocket = ({
    symbol,
    liveInterval = '1m',
}: UseCoinGeckoWebSocketProps): UseCoinGeckoWebSocketReturn => {
    const wsRef = useRef<WebSocket | null>(null)
    const [price, setPrice] = useState<ExtendedPriceData | null>(null)
    const [trades, setTrades] = useState<Trade[]>([])
    const [ohlcv, setOhlcv] = useState<OHLCData | null>(null)
    const [isWsReady, setIsWsReady] = useState(false)

    useEffect(() => {
        setPrice(null)
        setTrades([])
        setOhlcv(null)
        setIsWsReady(false)

        if (!symbol) return

        const pair = `${symbol.toLowerCase()}usdt`
        const streams = [`${pair}@ticker`, `${pair}@trade`, `${pair}@kline_${liveInterval}`].join('/')

        let attempts = 0
        let reconnectTimer: ReturnType<typeof setTimeout> | undefined
        let stopped = false

        const handleMessage = (event: MessageEvent) => {
            const { stream, data } = JSON.parse(event.data)

            if (stream.endsWith('@ticker')) {
                setPrice({
                    usd: Number(data.c ?? 0),
                    coin: data.s,
                    price: Number(data.c ?? 0),
                    change24h: Number(data.P ?? 0),
                    volume24h: Number(data.q ?? 0),
                    timestamp: data.E,
                })
            }

            if (stream.endsWith('@trade')) {
                const newTrade: Trade = {
                    price: Number(data.p ?? 0),
                    amount: Number(data.q ?? 0),
                    value: Number(data.p ?? 0) * Number(data.q ?? 0),
                    timestamp: data.T,
                    type: data.m ? 's' : 'b',
                }
                setTrades((prev) => [newTrade, ...prev].slice(0, 7))
            }

            if (stream.includes('@kline_')) {
                const k = data.k
                const candle: OHLCData = [
                    Math.floor(Number(k.t) / 1000),
                    Number(k.o ?? 0),
                    Number(k.h ?? 0),
                    Number(k.l ?? 0),
                    Number(k.c ?? 0),
                ]
                setOhlcv(candle)
            }
        }

        const connect = () => {
            const ws = new WebSocket(`${BINANCE_WS_BASE}?streams=${streams}`)
            wsRef.current = ws

            ws.onopen = () => {
                attempts = 0 // healthy connection — reset the backoff
                setIsWsReady(true)
            }
            ws.onmessage = handleMessage
            ws.onerror = () => setIsWsReady(false)
            ws.onclose = () => {
                setIsWsReady(false)
                if (stopped) return
                // exponential backoff with jitter: ~1s, 2s, 4s (capped), reopen + resubscribe
                const delay = Math.min(1000 * 2 ** attempts, 4000) + Math.random() * 500
                attempts += 1
                reconnectTimer = setTimeout(connect, delay)
            }
        }

        connect()

        return () => {
            stopped = true
            clearTimeout(reconnectTimer)
            wsRef.current?.close()
        }
    }, [symbol, liveInterval])

    return {
        price,
        trades,
        ohlcv,
        isConnected: isWsReady,
    }
}
