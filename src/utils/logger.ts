import type { LogLevel } from '../domain/types.js';

const LOG_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export class Logger {
  constructor(private readonly level: LogLevel) {}

  debug(message: string, extra?: unknown): void {
    this.write('debug', message, extra);
  }

  info(message: string, extra?: unknown): void {
    this.write('info', message, extra);
  }

  warn(message: string, extra?: unknown): void {
    this.write('warn', message, extra);
  }

  error(message: string, extra?: unknown): void {
    this.write('error', message, extra);
  }

  private write(level: LogLevel, message: string, extra?: unknown): void {
    if (LOG_ORDER[level] < LOG_ORDER[this.level]) {
      return;
    }

    const prefix = `[${new Date().toISOString()}] ${level.toUpperCase()} ${message}`;
    if (extra === undefined) {
      console.error(prefix);
      return;
    }

    console.error(prefix);
    console.error(JSON.stringify(extra, null, 2));
  }
}
