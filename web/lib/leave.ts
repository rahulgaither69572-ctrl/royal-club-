// Leaving a game page. A seat or an open bet is given up first, and the server's answer is waited for, because chips can come back
type Leave = () => Promise<void>;
let current: Leave | null = null;
let going = false;

// Registers what must happen before the page goes away. Returns the function that takes it back
export function beforeLeaving(leave: Leave) {
    current = leave;
    return () => { if (current === leave) current = null; };
}

export async function goTo(url: string) {
    if (going) return;
    going = true;
    await Promise.race([current?.(), new Promise(resolve => setTimeout(resolve, 3000))]);
    location.href = url;
}

// Closing or reloading the tab: there is no time to wait
export const leaveNow = () => { void current?.(); };

// A message about leaving is shown by the page that comes next
export const isGoing = () => going;
export const NOTICE = 'rc_notice';
