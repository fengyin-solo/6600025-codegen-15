export interface CanFrame {
  id: string;
  timestamp: number;
  arbitrationId: number;
  dlc: number;
  data: string;
  decoded: Record<string, number>;
  direction: 'RX' | 'TX';
}

export interface DbcSignal {
  name: string;
  startBit: number;
  bitLength: number;
  factor: number;
  offset: number;
  unit: string;
  minValue: number;
  maxValue: number;
  messageId: number;
}

export interface DbcMessage {
  id: number;
  name: string;
  dlc: number;
  sender: string;
  signals: DbcSignal[];
}

export interface BusStats {
  totalFrames: number;
  rxCount: number;
  txCount: number;
  errorCount: number;
  busLoad: number;
  lastUpdate: number;
}

export type TimelineEventType =
  | 'capture_start'
  | 'capture_stop'
  | 'anomaly'
  | 'manual_mark'
  | 'export'
  | 'dbc_load'
  | 'clear';

export type AnomalyType =
  | 'bus_overload'
  | 'signal_out_of_range'
  | 'invalid_checksum'
  | 'timeout'
  | 'error_frame';

export interface TimelineEventBase {
  id: string;
  timestamp: number;
  type: TimelineEventType;
  description: string;
}

export interface CaptureStartEvent extends TimelineEventBase {
  type: 'capture_start';
}

export interface CaptureStopEvent extends TimelineEventBase {
  type: 'capture_stop';
  frameCount: number;
}

export interface AnomalyEvent extends TimelineEventBase {
  type: 'anomaly';
  anomalyType: AnomalyType;
  severity: 'low' | 'medium' | 'high' | 'critical';
  relatedFrameId?: string;
  details: Record<string, unknown>;
}

export interface ManualMarkEvent extends TimelineEventBase {
  type: 'manual_mark';
  relatedFrameId?: string;
  author: string;
  color: string;
  tags?: string[];
}

export interface ExportEvent extends TimelineEventBase {
  type: 'export';
  format: 'csv' | 'json';
  recordCount: number;
  fileName: string;
}

export interface DbcLoadEvent extends TimelineEventBase {
  type: 'dbc_load';
  messageCount: number;
}

export interface ClearEvent extends TimelineEventBase {
  type: 'clear';
  clearedFrameCount: number;
  clearedEventCount: number;
}

export type TimelineEvent =
  | CaptureStartEvent
  | CaptureStopEvent
  | AnomalyEvent
  | ManualMarkEvent
  | ExportEvent
  | DbcLoadEvent
  | ClearEvent;
