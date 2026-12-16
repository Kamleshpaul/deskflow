import { router } from '@inertiajs/react';
import { XCircle } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';

interface Props {
    bookingId: number;
    seatLabel: string;
    date: string;
    disabled?: boolean;
    /** Button text; defaults to "Cancel". */
    label?: string;
    /** Runs once the booking is cancelled, e.g. to close a surrounding dialog. */
    onCancelled?: () => void;
    /** Whose booking it is, when an admin cancels someone else's. */
    ownerName?: string;
}

/** Cancel a booking after a confirmation dialog. The backend enforces the policy. */
export default function CancelBookingButton({
    bookingId,
    seatLabel,
    date,
    disabled,
    label,
    onCancelled,
    ownerName,
}: Props) {
    const [open, setOpen] = useState(false);
    const [processing, setProcessing] = useState(false);

    function cancel() {
        router.delete(`/bookings/${bookingId}`, {
            preserveScroll: true,
            onStart: () => setProcessing(true),
            onSuccess: () => onCancelled?.(),
            onFinish: () => {
                setProcessing(false);
                setOpen(false);
            },
        });
    }

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button variant="ghost" size="sm" className="text-destructive" disabled={disabled}>
                    <XCircle /> {label ?? 'Cancel'}
                </Button>
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{ownerName ? `Cancel ${ownerName}'s booking?` : 'Cancel this booking?'}</DialogTitle>
                    <DialogDescription>
                        Seat {seatLabel} on {date} becomes free for someone else.
                        {ownerName
                            ? ` ${ownerName} will see it as cancelled in their bookings.`
                            : ' You can book another seat afterwards.'}
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <DialogClose asChild>
                        <Button variant="outline">Keep it</Button>
                    </DialogClose>
                    <Button variant="destructive" onClick={cancel} disabled={processing}>
                        {processing ? 'Cancelling…' : 'Cancel booking'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
