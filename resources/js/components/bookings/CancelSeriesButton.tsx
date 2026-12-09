import { router } from '@inertiajs/react';
import { Repeat } from 'lucide-react';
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
    seriesId: number;
    seatLabel: string;
    disabled?: boolean;
}

/** Cancel a whole recurring series from today on. The backend enforces the policy. */
export default function CancelSeriesButton({ seriesId, seatLabel, disabled }: Props) {
    const [open, setOpen] = useState(false);
    const [processing, setProcessing] = useState(false);

    function cancel() {
        router.delete(`/booking-series/${seriesId}`, {
            preserveScroll: true,
            onStart: () => setProcessing(true),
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
                    <Repeat /> Cancel series
                </Button>
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Cancel this recurring booking?</DialogTitle>
                    <DialogDescription>
                        Every upcoming date in the {seatLabel} series is released. Days that already passed stay in your
                        history.
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <DialogClose asChild>
                        <Button variant="outline">Keep it</Button>
                    </DialogClose>
                    <Button variant="destructive" onClick={cancel} disabled={processing}>
                        {processing ? 'Cancelling…' : 'Cancel series'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
