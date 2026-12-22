/**
 * PROTOTYPE, not for the live game: the room behind `/slide`, where two phones
 * try passing a hint's tiles from one screen to the other. One room per
 * deploy, kept in memory, for one pair at a time. The phones do the thinking;
 * this pairs them, keeps the hints played, tells them the time so they can
 * share a clock, and passes everything else straight to the other phone.
 */

type Seat = 1 | 2;

interface Phone {
  id: string;
  seat: Seat;
  width: number;
  height: number;
  ws: WebSocket;
}

/** Far more than two phones need, and short of a leak. */
const MAX_BYTES = 1024;

export class SlideRoom {
  private phones: Phone[] = [];
  private turns: unknown[] = [];

  connect(request: Request): Response {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket', { status: 400 });
    }
    const query = new URL(request.url).searchParams;
    const id = (query.get('id') ?? '').slice(0, 40);
    // The same phone coming back takes its own seat again.
    const before = this.phones.find((p) => p.id === id);
    if (before) this.drop(before, 'Opened again');
    const taken = this.phones.map((p) => p.seat);
    const seat = before?.seat ?? ([1, 2] as const).find((s) => !taken.includes(s));

    const { 0: client, 1: server } = new WebSocketPair();
    server.accept();
    if (!seat) {
      server.send(JSON.stringify({ t: 'full' }));
      server.close(1000, 'Two phones are already here');
      return new Response(null, { status: 101, webSocket: client });
    }
    const size = (name: string) => Math.min(2000, Math.max(200, Number(query.get(name)) || 390));
    const phone: Phone = { id, seat, width: size('w'), height: size('h'), ws: server };
    this.phones.push(phone);
    server.addEventListener('message', (event) => {
      if (typeof event.data === 'string' && event.data.length <= MAX_BYTES) {
        this.hear(phone, event.data);
      }
    });
    const gone = () => {
      if (!this.phones.includes(phone)) return;
      this.drop(phone, 'Gone');
      this.tellAll();
    };
    server.addEventListener('close', gone);
    server.addEventListener('error', gone);
    this.tellAll();
    return new Response(null, { status: 101, webSocket: client });
  }

  private hear(from: Phone, raw: string): void {
    let message: { t?: unknown; sent?: unknown; turn?: unknown; n?: unknown };
    try {
      message = JSON.parse(raw) as typeof message;
    } catch {
      return;
    }
    if (message.t === 'time') {
      this.send(from, JSON.stringify({ t: 'time', sent: message.sent, now: Date.now() }));
      return;
    }
    if (message.t === 'restart') {
      this.turns = [];
      this.tellAll();
      return;
    }
    for (const phone of this.phones) if (phone !== from) this.send(phone, raw);
    // The hint counts the moment it's let go, so a dropped connection can't lose it.
    if (message.turn && message.n === this.turns.length) {
      this.turns.push(message.turn);
      this.tellAll();
    }
  }

  private tellAll(): void {
    for (const phone of this.phones) {
      const partner = this.phones.find((p) => p !== phone);
      this.send(
        phone,
        JSON.stringify({
          t: 'room',
          seat: phone.seat,
          turns: this.turns,
          partner: partner ? { width: partner.width, height: partner.height } : null,
        }),
      );
    }
  }

  private send(phone: Phone, raw: string): void {
    try {
      phone.ws.send(raw);
    } catch {
      // It went away mid-send. It gets the whole room again when it's back.
    }
  }

  private drop(phone: Phone, why: string): void {
    this.phones = this.phones.filter((p) => p !== phone);
    try {
      phone.ws.close(1000, why);
    } catch {
      // Already closed.
    }
  }
}
