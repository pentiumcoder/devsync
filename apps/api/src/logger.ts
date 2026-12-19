import { pino, type DestinationStream, type Logger } from 'pino';

export function createLogger(level: string, destination?: DestinationStream): Logger {
  const options = { level, base: { service: 'api' } };
  return destination ? pino(options, destination) : pino(options);
}
