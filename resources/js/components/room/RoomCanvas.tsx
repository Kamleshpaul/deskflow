import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, Ref } from 'react';

import { Button } from '@/components/ui/button';
import { clamp } from './geometry';
import SeatShape from './SeatShape';
import { SEAT_KIND_LABELS } from '../../types/room';
import type { Rect, ResizeHandle, Seat, SeatStatus } from '../../types/room';

export interface RoomSurfaceHandlers {
    onPointerDown?: (event: ReactPointerEvent<SVGSVGElement>) => void;
    onPointerMove?: (event: ReactPointerEvent<SVGSVGElement>) => void;
    onPointerUp?: (event: ReactPointerEvent<SVGSVGElement>) => void;
    onPointerCancel?: (event: ReactPointerEvent<SVGSVGElement>) => void;
}

export interface RoomCanvasProps {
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
    /** Cap the canvas at the viewport height on desktop instead of growing endlessly. */
    fitHeight?: boolean;
    /** The builder's Pan tool is active: dragging the map pans it. */
    panTool?: boolean;
    zoomable?: boolean;
    svgRef?: Ref<SVGSVGElement>;
    surfaceHandlers?: RoomSurfaceHandlers;
    onSeatPointerDown?: (seat: Seat, event: ReactPointerEvent<SVGGElement>) => void;
    onSeatClick?: (seat: Seat) => void;
    onSeatKeyDown?: (seat: Seat, event: ReactKeyboardEvent<SVGGElement>) => void;
    onHandlePointerDown?: (seat: Seat, handle: ResizeHandle, event: ReactPointerEvent<SVGRectElement>) => void;
}

interface ViewBox {
    scale: number;
    x: number;
    y: number;
}

type Gesture =
    | {
          kind: 'pan';
          pointerId: number;
          startX: number;
          startY: number;
          originX: number;
          originY: number;
          moved: boolean;
      }
    | {
          kind: 'pinch';
          startDistance: number;
          startScale: number;
          startCenter: { x: number; y: number };
          startX: number;
          startY: number;
      };

const MIN_SCALE = 1;
const MAX_SCALE = 6;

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
        case 'partial':
            return bookedBy ? `Partly booked (${bookedBy})` : 'Partly booked';
        default:
            return 'Free';
    }
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

function isApple(): boolean {
    return /Mac|iPhone|iPad/.test(navigator.userAgent);
}

/** Keeps the tooltip inside the canvas even when the seat sits at an edge. */
function tooltipX(value: number, width: number): number {
    const margin = Math.min(112, width / 2);
    return clamp(value, margin, Math.max(margin, width - margin));
}

export default function RoomCanvas({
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
    fitHeight = mode === 'view',
    panTool = false,
    zoomable = true,
    svgRef,
    surfaceHandlers,
    onSeatPointerDown,
    onSeatClick,
    onSeatKeyDown,
    onHandlePointerDown,
}: RoomCanvasProps) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const pointersRef = useRef(new Map<number, { x: number; y: number }>());
    const gestureRef = useRef<Gesture | null>(null);
    const suppressClickRef = useRef(false);
    const tooltipTimerRef = useRef<number | null>(null);
    const [hover, setHover] = useState<{ seat: Seat; x: number; y: number } | null>(null);
    const [size, setSize] = useState({ width: 0, height: 0 });
    const [view, setView] = useState<ViewBox>({ scale: 1, x: 0, y: 0 });
    const [panning, setPanning] = useState(false);
    /** Shown once, the first time someone scrolls over the map. */
    const [scrollHint, setScrollHint] = useState(false);
    const scrollHintShownRef = useRef(false);

    const aspect = planWidth && planHeight ? planWidth / planHeight : 4 / 3;
    const aspectRatio = String(aspect);

    useEffect(() => {
        const element = containerRef.current;
        if (!element || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) return;
            setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        return () => {
            if (tooltipTimerRef.current) window.clearTimeout(tooltipTimerRef.current);
        };
    }, []);

    const clampView = useCallback((next: ViewBox): ViewBox => {
        const element = containerRef.current;
        const width = element?.clientWidth ?? 0;
        const height = element?.clientHeight ?? 0;
        const scale = clamp(next.scale, MIN_SCALE, MAX_SCALE);
        if (scale === MIN_SCALE) return { scale: MIN_SCALE, x: 0, y: 0 };
        return {
            scale,
            x: clamp(next.x, width - width * scale, 0),
            y: clamp(next.y, height - height * scale, 0),
        };
    }, []);

    const zoomAt = useCallback(
        (factor: number, centerX: number, centerY: number) => {
            setView((current) => {
                const scale = clamp(current.scale * factor, MIN_SCALE, MAX_SCALE);
                const ratio = scale / current.scale;
                return clampView({
                    scale,
                    x: centerX - ratio * (centerX - current.x),
                    y: centerY - ratio * (centerY - current.y),
                });
            });
        },
        [clampView],
    );

    useEffect(() => {
        const element = containerRef.current;
        if (!element || !zoomable) return;
        const handleWheel = (event: WheelEvent) => {
            // A plain wheel scrolls the page past the map. Browsers report a trackpad pinch as
            // Ctrl + wheel with small steps, so those steps count for more.
            const zoomKey = event.ctrlKey || event.metaKey;
            if (!zoomKey && !panTool) {
                if (mode === 'view' && !scrollHintShownRef.current) {
                    scrollHintShownRef.current = true;
                    setScrollHint(true);
                    window.setTimeout(() => setScrollHint(false), 1800);
                }
                return;
            }
            event.preventDefault();
            const rect = element.getBoundingClientRect();
            const step = zoomKey ? clamp(event.deltaY, -40, 40) * 0.01 : event.deltaY * 0.0015;
            zoomAt(Math.exp(-step), event.clientX - rect.left, event.clientY - rect.top);
        };
        element.addEventListener('wheel', handleWheel, { passive: false });
        return () => element.removeEventListener('wheel', handleWheel);
    }, [mode, panTool, zoomable, zoomAt]);

    const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
        pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (pointersRef.current.size === 1 && !gestureRef.current) {
            suppressClickRef.current = false;
        }

        if (pointersRef.current.size === 2) {
            // The builder's marquee/resize gestures own the pointers unless the
            // Pan tool is active, so only pinch there or in view mode.
            if (mode === 'edit' && !panTool) return;
            const points = [...pointersRef.current.values()];
            const rect = containerRef.current?.getBoundingClientRect();
            const center = {
                x: (points[0].x + points[1].x) / 2 - (rect?.left ?? 0),
                y: (points[0].y + points[1].y) / 2 - (rect?.top ?? 0),
            };
            gestureRef.current = {
                kind: 'pinch',
                startDistance: Math.max(distance(points[0], points[1]), 1),
                startScale: view.scale,
                startCenter: center,
                startX: view.x,
                startY: view.y,
            };
            for (const pointerId of pointersRef.current.keys()) {
                try {
                    event.currentTarget.setPointerCapture(pointerId);
                } catch {
                    // The pointer may already be gone; ignoring is fine.
                }
            }
            return;
        }

        if (pointersRef.current.size !== 1) return;

        const canPan = panTool || (mode === 'view' && view.scale > MIN_SCALE);
        gestureRef.current = canPan
            ? {
                  kind: 'pan',
                  pointerId: event.pointerId,
                  startX: event.clientX,
                  startY: event.clientY,
                  originX: view.x,
                  originY: view.y,
                  moved: false,
              }
            : null;
    };

    const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (!pointersRef.current.has(event.pointerId)) return;
        pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

        const gesture = gestureRef.current;
        if (!gesture) return;

        if (gesture.kind === 'pan') {
            const dx = event.clientX - gesture.startX;
            const dy = event.clientY - gesture.startY;
            if (!gesture.moved && Math.hypot(dx, dy) < 4) return;
            if (!gesture.moved) {
                gesture.moved = true;
                suppressClickRef.current = true;
                setPanning(true);
                try {
                    event.currentTarget.setPointerCapture(event.pointerId);
                } catch {
                    // Ignore a pointer that already ended.
                }
            }
            setView(clampView({ scale: view.scale, x: gesture.originX + dx, y: gesture.originY + dy }));
            return;
        }

        if (pointersRef.current.size < 2) return;
        const points = [...pointersRef.current.values()];
        const rect = containerRef.current?.getBoundingClientRect();
        const center = {
            x: (points[0].x + points[1].x) / 2 - (rect?.left ?? 0),
            y: (points[0].y + points[1].y) / 2 - (rect?.top ?? 0),
        };
        const scale = clamp(
            gesture.startScale * (distance(points[0], points[1]) / gesture.startDistance),
            MIN_SCALE,
            MAX_SCALE,
        );
        const ratio = scale / gesture.startScale;
        suppressClickRef.current = true;
        setView(
            clampView({
                scale,
                x: center.x - (gesture.startCenter.x - gesture.startX) * ratio,
                y: center.y - (gesture.startCenter.y - gesture.startY) * ratio,
            }),
        );
    };

    const finishPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
        pointersRef.current.delete(event.pointerId);
        const gesture = gestureRef.current;
        if (gesture && (gesture.kind === 'pinch' || gesture.pointerId === event.pointerId)) {
            gestureRef.current = null;
        }
        if (pointersRef.current.size === 0) setPanning(false);
        try {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
            }
        } catch {
            // Ignore a pointer that already ended.
        }
    };

    const showPinnedTooltip = (seat: Seat) => {
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        if (tooltipTimerRef.current) window.clearTimeout(tooltipTimerRef.current);
        setHover({
            seat,
            x: tooltipX(((seat.x + seat.w / 2) / 100) * rect.width, rect.width),
            y: ((seat.y + seat.h / 2) / 100) * rect.height,
        });
        tooltipTimerRef.current = window.setTimeout(() => setHover(null), 2500);
    };

    const handleSeatEnter = (seat: Seat, event: ReactPointerEvent<SVGGElement>) => {
        if (mode !== 'view') return;
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        setHover({
            seat,
            x: tooltipX(event.clientX - rect.left, rect.width),
            y: event.clientY - rect.top,
        });
    };

    const handleSeatClick = (seat: Seat) => {
        if (suppressClickRef.current) return;

        // View pages decide what a tap means (booking, details, starring); without a
        // handler the pinned tooltip still explains the seat on touch screens.
        if (onSeatClick) {
            onSeatClick(seat);
            return;
        }

        if (mode === 'view') {
            showPinnedTooltip(seat);
        }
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
    const panMode = panTool || (mode === 'view' && view.scale > MIN_SCALE);
    const canvasCursor = panning ? 'grabbing' : panMode ? 'grab' : cursor;

    return (
        <div
            ref={containerRef}
            className={`relative w-full overflow-hidden rounded-xl border bg-card ${className ?? ''}`}
            style={{
                aspectRatio,
                // Fit the viewport height for wide/square plans, but never shrink a tall plan below
                // min(100%, 36rem) wide: long rooms scroll with the page instead of turning into a sliver.
                maxWidth: fitHeight ? `max(calc((100dvh - 16rem) * ${aspect}), min(100%, 36rem))` : undefined,
                marginInline: fitHeight ? 'auto' : undefined,
                touchAction: view.scale > 1 || panTool || mode === 'edit' ? 'none' : 'pan-y',
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishPointer}
            onPointerCancel={finishPointer}
            onDoubleClick={
                mode === 'view' && zoomable
                    ? (event) => {
                          const rect = containerRef.current?.getBoundingClientRect();
                          if (!rect) return;
                          zoomAt(1.6, event.clientX - rect.left, event.clientY - rect.top);
                      }
                    : undefined
            }
        >
            <div
                className="absolute inset-0 origin-top-left"
                style={{
                    transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`,
                    transition: panning ? 'none' : 'transform 120ms ease-out',
                }}
            >
                {planUrl ? (
                    <img
                        src={planUrl}
                        alt={planName ?? 'Room plan'}
                        draggable={false}
                        className="absolute inset-0 h-full w-full select-none object-contain"
                    />
                ) : (
                    <div
                        aria-hidden
                        className="absolute inset-0"
                        style={{
                            backgroundImage:
                                'linear-gradient(to right, var(--color-border, #e2e8f0) 1px, transparent 1px), linear-gradient(to bottom, var(--color-border, #e2e8f0) 1px, transparent 1px)',
                            backgroundSize: '5% 5%',
                        }}
                    />
                )}
                <svg
                    ref={svgRef}
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    role="group"
                    aria-label={mode === 'view' ? 'Room plan booking map' : 'Room plan seat editor'}
                    className="absolute inset-0 h-full w-full select-none"
                    style={{ cursor: canvasCursor }}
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
                                containerWidth={size.width}
                                onPointerDown={onSeatPointerDown}
                                onClick={mode === 'view' || onSeatClick ? handleSeatClick : undefined}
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
                            fill="color-mix(in oklab, var(--color-primary, #4338ca) 8%, transparent)"
                            stroke="var(--color-primary, #4338ca)"
                            strokeWidth={1}
                            strokeDasharray="4 3"
                            vectorEffect="non-scaling-stroke"
                        />
                    )}
                </svg>
            </div>

            {scrollHint && (
                <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center px-3">
                    <span className="rounded-full border bg-background/90 px-3 py-1 text-xs text-muted-foreground shadow-sm backdrop-blur">
                        Hold {isApple() ? '⌘' : 'Ctrl'} while scrolling to zoom
                    </span>
                </div>
            )}

            {zoomable && (
                <div
                    className="absolute top-2 right-2 z-10 flex items-center gap-0.5 rounded-lg border bg-background/90 p-1 shadow-sm backdrop-blur"
                    onPointerDown={(event) => event.stopPropagation()}
                    onDoubleClick={(event) => event.stopPropagation()}
                >
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Zoom out"
                        disabled={view.scale <= MIN_SCALE}
                        onClick={() => zoomAt(1 / 1.4, size.width / 2, size.height / 2)}
                    >
                        <ZoomOut />
                    </Button>
                    <span className="w-9 text-center text-[10px] font-medium tabular-nums text-muted-foreground">
                        {Math.round(view.scale * 100)}%
                    </span>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Zoom in"
                        disabled={view.scale >= MAX_SCALE}
                        onClick={() => zoomAt(1.4, size.width / 2, size.height / 2)}
                    >
                        <ZoomIn />
                    </Button>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Fit to view"
                        disabled={view.scale === MIN_SCALE}
                        onClick={() => setView({ scale: MIN_SCALE, x: 0, y: 0 })}
                    >
                        <Maximize2 />
                    </Button>
                </div>
            )}

            {mode === 'view' && hover && hoveredStatus && (
                <div
                    className="pointer-events-none absolute z-10 w-max max-w-[14rem] rounded-md bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-lg ring-1 ring-foreground/10"
                    style={{
                        left: hover.x,
                        top: hover.y,
                        transform: tooltipBelow ? 'translate(-50%, 14px)' : 'translate(-50%, calc(-100% - 12px))',
                    }}
                >
                    <p className="font-medium">{hover.seat.label}</p>
                    <p className="text-muted-foreground">{SEAT_KIND_LABELS[hover.seat.kind]}</p>
                    <p className="text-muted-foreground">{statusText(hoveredStatus, bookedByFor?.(hover.seat))}</p>
                </div>
            )}
        </div>
    );
}
