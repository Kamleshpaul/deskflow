import { useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, Ref } from 'react';

import { clamp } from './geometry';
import SeatShape from './SeatShape';
import type { Rect, ResizeHandle, Seat, SeatStatus } from '../../types/floor';

export interface FloorSurfaceHandlers {
    onPointerDown?: (event: ReactPointerEvent<SVGSVGElement>) => void;
    onPointerMove?: (event: ReactPointerEvent<SVGSVGElement>) => void;
    onPointerUp?: (event: ReactPointerEvent<SVGSVGElement>) => void;
    onPointerCancel?: (event: ReactPointerEvent<SVGSVGElement>) => void;
}

export interface FloorCanvasProps {
    seats: Seat[];
    mode: 'edit' | 'view';
    statusFor?: (seat: Seat) => SeatStatus;
    bookedByFor?: (seat: Seat) => string | undefined;
    selectedIds?: ReadonlySet<string>;
    planUrl?: string;
    planName?: string;
    planWidth?: number;
    planHeight?: number;
    className?: string;
    cursor?: string;
    marquee?: Rect | null;
    showHandles?: boolean;
    svgRef?: Ref<SVGSVGElement>;
    surfaceHandlers?: FloorSurfaceHandlers;
    onSeatPointerDown?: (seat: Seat, event: ReactPointerEvent<SVGGElement>) => void;
    onSeatClick?: (seat: Seat) => void;
    onSeatKeyDown?: (seat: Seat, event: ReactKeyboardEvent<SVGGElement>) => void;
    onHandlePointerDown?: (seat: Seat, handle: ResizeHandle, event: ReactPointerEvent<SVGRectElement>) => void;
}

function statusText(status: SeatStatus, bookedBy?: string): string {
    switch (status) {
        case 'taken':
            return bookedBy ? `Booked by ${bookedBy}` : 'Booked';
        case 'mine':
            return bookedBy ? `Your booking (${bookedBy})` : 'Your booking';
        case 'inactive':
            return 'Inactive';
        case 'selected':
            return 'Selected';
        default:
            return 'Free';
    }
}

export default function FloorCanvas({
    seats,
    mode,
    statusFor,
    bookedByFor,
    selectedIds,
    planUrl,
    planName,
    planWidth,
    planHeight,
    className,
    cursor = 'default',
    marquee,
    showHandles = false,
    svgRef,
    surfaceHandlers,
    onSeatPointerDown,
    onSeatClick,
    onSeatKeyDown,
    onHandlePointerDown,
}: FloorCanvasProps) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const [hover, setHover] = useState<{ seat: Seat; x: number; y: number } | null>(null);
    const aspectRatio = planWidth && planHeight ? `${planWidth} / ${planHeight}` : '4 / 3';

    const handleSeatEnter = (seat: Seat, event: ReactPointerEvent<SVGGElement>) => {
        if (mode !== 'view') return;
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        setHover({
            seat,
            x: clamp(event.clientX - rect.left, 80, Math.max(80, rect.width - 80)),
            y: event.clientY - rect.top,
        });
    };

    const handleSeatClick = (seat: Seat) => {
        if (!onSeatClick) return;
        if (mode === 'view') {
            const status = statusFor?.(seat) ?? (seat.is_active ? 'free' : 'inactive');
            if (status !== 'free') return;
        }
        onSeatClick(seat);
    };

    const handleSeatKeyDown = (seat: Seat, event: ReactKeyboardEvent<SVGGElement>) => {
        if (onSeatKeyDown) {
            onSeatKeyDown(seat, event);
            return;
        }
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            handleSeatClick(seat);
        }
    };

    const hoveredStatus = hover ? (statusFor?.(hover.seat) ?? (hover.seat.is_active ? 'free' : 'inactive')) : null;
    const tooltipBelow = hover ? hover.y < 70 : false;

    return (
        <div
            ref={containerRef}
            className={`relative w-full overflow-hidden rounded-xl border border-slate-200 bg-white ${className ?? ''}`}
            style={{ aspectRatio }}
        >
            {planUrl ? (
                <img
                    src={planUrl}
                    alt={planName ?? 'Floor plan'}
                    draggable={false}
                    className="absolute inset-0 h-full w-full select-none object-contain"
                />
            ) : (
                <div
                    aria-hidden
                    className="absolute inset-0"
                    style={{
                        backgroundImage:
                            'linear-gradient(to right, #e2e8f0 1px, transparent 1px), linear-gradient(to bottom, #e2e8f0 1px, transparent 1px)',
                        backgroundSize: '5% 5%',
                    }}
                />
            )}
            <svg
                ref={svgRef}
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                role="group"
                aria-label={mode === 'view' ? 'Floor plan booking map' : 'Floor plan seat editor'}
                className="absolute inset-0 h-full w-full touch-none select-none"
                style={{ cursor }}
                {...surfaceHandlers}
            >
                {seats.map((seat) => {
                    const selected = selectedIds?.has(String(seat.id)) ?? false;
                    const status: SeatStatus = selected
                        ? 'selected'
                        : (statusFor?.(seat) ?? (seat.is_active ? 'free' : 'inactive'));
                    return (
                        <SeatShape
                            key={String(seat.id)}
                            seat={seat}
                            status={status}
                            mode={mode}
                            selected={selected}
                            showHandles={showHandles && selected}
                            onPointerDown={onSeatPointerDown}
                            onClick={onSeatClick ? handleSeatClick : undefined}
                            onKeyDown={handleSeatKeyDown}
                            onPointerEnter={handleSeatEnter}
                            onPointerLeave={() => setHover(null)}
                            onHandlePointerDown={onHandlePointerDown}
                        />
                    );
                })}
                {marquee && marquee.w > 0 && marquee.h > 0 && (
                    <rect
                        x={marquee.x}
                        y={marquee.y}
                        width={marquee.w}
                        height={marquee.h}
                        fill="rgba(67, 56, 202, 0.08)"
                        stroke="#4338ca"
                        strokeWidth={1}
                        strokeDasharray="4 3"
                        vectorEffect="non-scaling-stroke"
                    />
                )}
            </svg>
            {mode === 'view' && hover && hoveredStatus && (
                <div
                    className="pointer-events-none absolute z-10 w-max max-w-[14rem] rounded-md bg-slate-900 px-2.5 py-1.5 text-xs text-white shadow-lg"
                    style={{
                        left: hover.x,
                        top: hover.y,
                        transform: tooltipBelow ? 'translate(-50%, 14px)' : 'translate(-50%, calc(-100% - 12px))',
                    }}
                >
                    <p className="font-medium">{hover.seat.label}</p>
                    <p className="capitalize text-slate-300">{hover.seat.kind}</p>
                    <p className="text-slate-300">{statusText(hoveredStatus, bookedByFor?.(hover.seat))}</p>
                </div>
            )}
        </div>
    );
}
