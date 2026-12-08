import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

import type { ResizeHandle, Seat, SeatKind, SeatStatus } from '../../types/floor';

interface Palette {
    fill: string;
    stroke: string;
    text: string;
}

const KIND_PALETTES: Record<SeatKind, Palette> = {
    desk: { fill: '#e0f2fe', stroke: '#0284c7', text: '#0c4a6e' },
    standing: { fill: '#fef3c7', stroke: '#d97706', text: '#78350f' },
    room: { fill: '#ede9fe', stroke: '#7c3aed', text: '#4c1d95' },
};

const STATUS_PALETTES: Record<SeatStatus, Palette> = {
    free: { fill: '#dcfce7', stroke: '#16a34a', text: '#14532d' },
    taken: { fill: '#ffe4e6', stroke: '#e11d48', text: '#881337' },
    mine: { fill: '#dbeafe', stroke: '#2563eb', text: '#1e3a8a' },
    inactive: { fill: '#e2e8f0', stroke: '#94a3b8', text: '#475569' },
    selected: { fill: '#e0e7ff', stroke: '#4338ca', text: '#312e81' },
};

const HANDLE_SIZE = 1.8;

const HANDLES: Array<{ handle: ResizeHandle; cursor: string }> = [
    { handle: 'nw', cursor: 'nwse-resize' },
    { handle: 'ne', cursor: 'nesw-resize' },
    { handle: 'sw', cursor: 'nesw-resize' },
    { handle: 'se', cursor: 'nwse-resize' },
];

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

export interface SeatShapeProps {
    seat: Seat;
    status: SeatStatus;
    mode: 'edit' | 'view';
    selected?: boolean;
    showHandles?: boolean;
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
    onPointerDown,
    onClick,
    onKeyDown,
    onPointerEnter,
    onPointerLeave,
    onHandlePointerDown,
}: SeatShapeProps) {
    const palette =
        mode === 'view'
            ? STATUS_PALETTES[status]
            : seat.is_active
              ? KIND_PALETTES[seat.kind]
              : STATUS_PALETTES.inactive;
    const cx = seat.x + seat.w / 2;
    const cy = seat.y + seat.h / 2;
    const fontSize = Math.max(1.4, Math.min(3, seat.w * 0.22, seat.h * 0.45));
    const label = fitLabel(seat.label || '?', Math.max(2, Math.floor(seat.w / (fontSize * 0.62))));
    const inactive = status === 'inactive' || !seat.is_active;
    const stroke = selected ? '#4338ca' : palette.stroke;
    const strokeWidth = selected ? 0.6 : 0.3;
    const ariaLabel = `${seat.label || 'Unlabelled seat'}, ${seat.kind}${inactive ? ', inactive' : ''}`;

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
            <rect
                x={seat.x}
                y={seat.y}
                width={seat.w}
                height={seat.h}
                rx={1.4}
                fill={palette.fill}
                stroke={stroke}
                strokeWidth={strokeWidth}
                strokeDasharray={inactive ? '1.6 1.1' : undefined}
                opacity={inactive ? 0.75 : 1}
                className="transition-colors duration-150 group-hover:brightness-95"
            />
            <rect
                x={seat.x - 0.5}
                y={seat.y - 0.5}
                width={seat.w + 1}
                height={seat.h + 1}
                rx={1.8}
                fill="none"
                stroke="#4338ca"
                strokeWidth={0.4}
                strokeDasharray="1.2 0.9"
                className="pointer-events-none opacity-0 group-focus-visible:opacity-100"
            />
            <text
                x={cx}
                y={cy}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={fontSize}
                fill={palette.text}
                className="pointer-events-none select-none font-medium"
            >
                {label}
            </text>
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
                            fill="#ffffff"
                            stroke="#4338ca"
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
