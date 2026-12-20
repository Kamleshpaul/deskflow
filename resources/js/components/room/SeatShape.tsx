import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

import { clamp } from './geometry';
import { SEAT_TONES, SELECTED_TONE } from '@/lib/seat-colors';
import type { SeatToneColors } from '@/lib/seat-colors';
import { SEAT_KIND_LABELS } from '../../types/room';
import type { ResizeHandle, Seat, SeatKind, SeatStatus } from '../../types/room';

/** Smallest label we are willing to render, in screen pixels. */
const MIN_LABEL_PX = 10;
/** Smallest tap target we aim for, in screen pixels. */
const TAP_TARGET_PX = 32;
const HANDLE_SIZE = 1.8;

const KIND_TONES: Record<SeatKind, SeatToneColors> = {
    desk: {
        fill: 'var(--color-muted, #f1f5f9)',
        stroke: 'color-mix(in oklab, var(--color-foreground, #0f172a) 40%, transparent)',
        text: 'var(--color-foreground, #0f172a)',
    },
    standing: {
        fill: 'color-mix(in oklab, var(--color-warning, #f59e0b) 20%, transparent)',
        stroke: 'var(--color-warning, #d97706)',
        text: 'var(--color-foreground, #0f172a)',
    },
    room: {
        fill: 'color-mix(in oklab, var(--color-info, #3b82f6) 20%, transparent)',
        stroke: 'var(--color-info, #2563eb)',
        text: 'var(--color-foreground, #0f172a)',
    },
};

const HANDLES: Array<{ handle: ResizeHandle; cursor: string }> = [
    { handle: 'nw', cursor: 'nwse-resize' },
    { handle: 'ne', cursor: 'nesw-resize' },
    { handle: 'sw', cursor: 'nesw-resize' },
    { handle: 'se', cursor: 'nwse-resize' },
];

const STATUS_LABELS: Record<SeatStatus, string> = {
    free: 'Free',
    taken: 'Booked',
    mine: 'Your booking',
    inactive: 'Inactive',
    selected: 'Selected',
    partial: 'Partly booked',
};

function handlePosition(seat: Seat, handle: ResizeHandle): { x: number; y: number } {
    return {
        x: handle.includes('w') ? seat.x : seat.x + seat.w,
        y: handle.includes('n') ? seat.y : seat.y + seat.h,
    };
}

function fitLabel(label: string, maxChars: number): string {
    if (label.length <= maxChars) return label;
    if (maxChars <= 1) return '…';
    return `${label.slice(0, maxChars - 1)}…`;
}

/** A five-point star in viewBox units, drawn at the top-right corner of a favorite seat. */
function starPoints(cx: number, cy: number, outer: number): string {
    const inner = outer * 0.45;
    const points: string[] = [];

    for (let index = 0; index < 10; index += 1) {
        const radius = index % 2 === 0 ? outer : inner;
        const angle = (Math.PI / 5) * index - Math.PI / 2;
        points.push(`${(cx + Math.cos(angle) * radius).toFixed(2)},${(cy + Math.sin(angle) * radius).toFixed(2)}`);
    }

    return points.join(' ');
}

function toneFor(status: SeatStatus, mode: 'edit' | 'view', seat: Seat): SeatToneColors {
    if (status === 'selected') return SELECTED_TONE;
    // A partly booked seat is drawn free with a taken overlay by the shape itself.
    if (status === 'partial') return SEAT_TONES.free;
    if (mode === 'view') {
        return status === 'inactive' ? SEAT_TONES.inactive : SEAT_TONES[status];
    }
    if (!seat.is_active) return SEAT_TONES.inactive;
    return KIND_TONES[seat.kind];
}

export interface SeatShapeProps {
    seat: Seat;
    status: SeatStatus;
    mode: 'edit' | 'view';
    selected?: boolean;
    showHandles?: boolean;
    /** Rendered width of the map in pixels, used to keep labels legible. */
    containerWidth?: number;
    onPointerDown?: (seat: Seat, event: ReactPointerEvent<SVGGElement>) => void;
    onClick?: (seat: Seat) => void;
    onKeyDown?: (seat: Seat, event: ReactKeyboardEvent<SVGGElement>) => void;
    onPointerEnter?: (seat: Seat, event: ReactPointerEvent<SVGGElement>) => void;
    onPointerLeave?: (seat: Seat) => void;
    onHandlePointerDown?: (seat: Seat, handle: ResizeHandle, event: ReactPointerEvent<SVGRectElement>) => void;
}

export default function SeatShape({
    seat,
    status,
    mode,
    selected = false,
    showHandles = false,
    containerWidth,
    onPointerDown,
    onClick,
    onKeyDown,
    onPointerEnter,
    onPointerLeave,
    onHandlePointerDown,
}: SeatShapeProps) {
    const tone = toneFor(status, mode, seat);
    const cx = seat.x + seat.w / 2;
    const cy = seat.y + seat.h / 2;
    const width = containerWidth && containerWidth > 0 ? containerWidth : 900;

    // Font size lives in viewBox units, so it shrinks with the canvas on a
    // phone. Clamp it to a readable pixel floor, and hide it when the seat is
    // too small to fit even that (the tooltip still shows the label).
    const minFont = (MIN_LABEL_PX / width) * 100;
    const desiredFont = Math.min(3, seat.w * 0.24, seat.h * 0.5);
    const fontSize = Math.max(desiredFont, minFont);
    const fitsLabel = fontSize <= seat.h * 0.72 && fontSize * 0.6 <= seat.w * 0.8;
    const label = fitLabel(seat.label || '?', Math.max(2, Math.floor((seat.w * 0.82) / (fontSize * 0.6))));

    // Invisible padding enlarges the tap target without changing the drawing.
    const minSide = Math.min(seat.w, seat.h);
    const hitPad = clamp(((TAP_TARGET_PX / width) * 100 - minSide) / 2, 0, 2);
    const inactive = status === 'inactive' || !seat.is_active;
    const favorite = mode === 'view' && seat.is_favorite === true;
    const starSize = Math.min(2.2, Math.max(0.9, Math.min(seat.w, seat.h) * 0.22));
    const ariaLabel = `${seat.label || 'Unlabelled seat'}, ${SEAT_KIND_LABELS[seat.kind].toLowerCase()}, ${STATUS_LABELS[status]}${favorite ? ', favorite' : ''}`;

    return (
        <g
            role="button"
            tabIndex={0}
            aria-label={ariaLabel}
            aria-pressed={selected}
            transform={`rotate(${seat.rotation} ${cx} ${cy})`}
            className="group cursor-pointer outline-none"
            onPointerDown={(event) => onPointerDown?.(seat, event)}
            onClick={() => onClick?.(seat)}
            onKeyDown={(event) => onKeyDown?.(seat, event)}
            onPointerEnter={(event) => onPointerEnter?.(seat, event)}
            onPointerLeave={() => onPointerLeave?.(seat)}
        >
            {hitPad > 0 && (
                <rect
                    x={seat.x - hitPad}
                    y={seat.y - hitPad}
                    width={seat.w + hitPad * 2}
                    height={seat.h + hitPad * 2}
                    rx={2}
                    fill="transparent"
                    pointerEvents="all"
                />
            )}
            <rect
                x={seat.x}
                y={seat.y}
                width={seat.w}
                height={seat.h}
                rx={1.4}
                fill={tone.fill}
                stroke={tone.stroke}
                strokeWidth={selected ? 2.5 : 1.5}
                strokeDasharray={inactive ? '1.6 1.1' : undefined}
                opacity={inactive ? 0.75 : 1}
                vectorEffect="non-scaling-stroke"
                className="transition-opacity duration-150"
            />
            {/* Partly booked: one half is taken, the other is still free. */}
            {status === 'partial' && (
                <g className="pointer-events-none">
                    <rect
                        x={seat.x + seat.w / 2}
                        y={seat.y}
                        width={seat.w / 2}
                        height={seat.h}
                        rx={1}
                        fill={SEAT_TONES.taken.fill}
                        opacity={0.6}
                    />
                    <line
                        x1={seat.x + seat.w / 2}
                        y1={seat.y}
                        x2={seat.x + seat.w / 2}
                        y2={seat.y + seat.h}
                        stroke={SEAT_TONES.taken.stroke}
                        strokeWidth={1}
                        strokeDasharray="2 1.5"
                        vectorEffect="non-scaling-stroke"
                        opacity={0.7}
                    />
                </g>
            )}
            {/* Hover / keyboard focus ring. */}
            <rect
                x={seat.x - 0.5}
                y={seat.y - 0.5}
                width={seat.w + 1}
                height={seat.h + 1}
                rx={1.8}
                fill="none"
                stroke="var(--color-ring, #6366f1)"
                strokeWidth={2}
                strokeDasharray="3 2"
                vectorEffect="non-scaling-stroke"
                className="pointer-events-none opacity-0 transition-opacity group-hover:opacity-70 group-focus-visible:opacity-100"
            />
            {/* Subtle pulse ring around the seat booked by the current user. */}
            {mode === 'view' && status === 'mine' && (
                <rect
                    x={seat.x - 0.7}
                    y={seat.y - 0.7}
                    width={seat.w + 1.4}
                    height={seat.h + 1.4}
                    rx={2}
                    fill="none"
                    stroke={SEAT_TONES.mine.stroke}
                    strokeWidth={1.5}
                    vectorEffect="non-scaling-stroke"
                    className="pointer-events-none animate-pulse motion-reduce:animate-none"
                />
            )}
            {favorite && (
                <polygon
                    points={starPoints(seat.x + seat.w - starSize * 1.15, seat.y + starSize * 1.15, starSize)}
                    fill="var(--color-warning, #f59e0b)"
                    stroke="var(--color-background, #ffffff)"
                    strokeWidth={0.2}
                    className="pointer-events-none"
                />
            )}
            {fitsLabel && (
                <text
                    x={cx}
                    y={cy}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={fontSize}
                    fill={tone.text}
                    className="pointer-events-none select-none font-medium"
                >
                    {label}
                </text>
            )}
            {showHandles &&
                HANDLES.map(({ handle, cursor }) => {
                    const position = handlePosition(seat, handle);
                    return (
                        <rect
                            key={handle}
                            x={position.x - HANDLE_SIZE / 2}
                            y={position.y - HANDLE_SIZE / 2}
                            width={HANDLE_SIZE}
                            height={HANDLE_SIZE}
                            rx={0.5}
                            fill="var(--color-background, #ffffff)"
                            stroke="var(--color-primary, #4f46e5)"
                            strokeWidth={1}
                            vectorEffect="non-scaling-stroke"
                            style={{ cursor }}
                            onPointerDown={(event) => {
                                event.stopPropagation();
                                onHandlePointerDown?.(seat, handle, event);
                            }}
                        />
                    );
                })}
        </g>
    );
}
