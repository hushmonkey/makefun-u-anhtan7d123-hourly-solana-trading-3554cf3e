import { runBars } from './vendor/makefun-bars.ts';
import { createInterface } from 'node:readline';

// Simple Moving Average bot for SOL token
const SMA_PERIOD = 10n;

const rl = createInterface({
  input: process.stdin,
  crlfDelay: Infinity
});

let state: any = null;

rl.on('line', async (line) => {
  if (state === null) {
    // First line should be 'hello'
    try {
      const msg = JSON.parse(line);
      if (msg.type === 'hello') {
        state = new BarsState(msg as any);
        console.log('Bot started');
      }
    } catch (e) {
      // Not a hello message, ignore
    }
  } else {
    // It's a batch
    try {
      const msg = JSON.parse(line);
      if (msg.type === 'batch') {
        // Call the bot's onBatch function
        const orders = await state.onBatch(msg as any);
        // Output the orders as JSON
        const reply = {
          type: 'reply',
          seq: msg.seq,
          orders: orders
        };
        process.stdout.write(JSON.stringify(reply) + '\n');
      }
    } catch (e) {
      // Malformed batch, ignore
    }
  }
});

rl.on('close', () => {
  // Handle done message
  if (state !== null) {
    // We don't need to do anything special here
  }
});

rl.on('error', (err) => {
  console.error('Error:', err);
  process.exit(1);
});

(async () => {
  try {
    // Wait for the first hello message
    await new Promise(resolve => {
      rl.on('line', (line) => {
        try {
          const msg = JSON.parse(line);
          if (msg.type === 'hello') {
            state = new BarsState(msg as any);
            resolve();
          }
        } catch (e) {
          // Ignore non-hello lines
        }
      });
    });

    // Run the bot
    await runBars({
      onHello: (state) => {
        // Initialize any state here if needed
        console.log('onHello called');
      },
      onBatch: async (state) => {
        // Simple SMA bot for SOL token
        const symbol = 'SOL';
        const bars = state.latest.get(symbol);
        if (!bars) {
          // No bars yet, don't trade
          return [];
        }

        // Get the close prices for the last SMA_PERIOD bars
        const closes = state.latest.get(symbol)?.closes;
        if (!bars || bars.length < SMA_PERIOD) {
          return [];
        }

        // Calculate SMA
        let sum = 0n;
        for (let i = bars.length - SMA_PERIOD; i < bars.length; i++) {
          sum += BigInt(bars[i].c);
        }
        const sma = sum / SMA_PERIOD;

        // Get current close
        const currentClose = BigInt(bars[bars.length - 1].c);

        // Simple strategy: if price > SMA, buy; if price < SMA, sell
        const orders = [];
        const position = state.positions.get(symbol);

        if (currentClose > sma) {
          // Buy if not holding or add to position
          if (position === undefined || position.qty === 0n) {
            const notional = state.cash / 10n; // Simple: use 10% of cash
            if (notional > 0n) {
              orders.push({
                side: 'buy',
                symbol: symbol,
                notional_quote_units: notional,
                max_slippage_bps: 100
              });
            }
          }
        } else {
          // Sell if holding
          if (position !== undefined && position.qty > 0n) {
            orders.push({
              side: 'sell',
              symbol: symbol,
              qty: position.qty,
              max_slippage_bps: 100
            });
          }
        }

        return orders;
      }
    });
  }
})();