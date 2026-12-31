from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

TOO_LARGE_MESSAGE = "This recording is too large. Please record a shorter one."


class _BodyTooLargeError(Exception):
    pass


class UploadLimitMiddleware:
    """Refuses request bodies over `max_bytes`. The form parser would
    otherwise store an upload of any size on disk before our own code runs.
    Counts the bytes as they arrive, because Content-Length can be missing."""

    def __init__(self, app: ASGIApp, max_bytes: int) -> None:
        self._app = app
        self._max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return

        length = dict(scope["headers"]).get(b"content-length", b"")
        if length.isdigit() and int(length) > self._max_bytes:
            await self._refuse(scope, receive, send)
            return

        received = 0
        too_large = False
        started = False

        async def limited_receive() -> Message:
            nonlocal received, too_large
            message = await receive()
            received += len(message.get("body", b""))
            if received > self._max_bytes:
                too_large = True
                raise _BodyTooLargeError
            return message

        async def tracked_send(message: Message) -> None:
            nonlocal started
            # FastAPI turns an error while reading the form into its own 400;
            # hold that back so the client gets the 413 below.
            if too_large and not started:
                return
            started = True
            await send(message)

        try:
            await self._app(scope, limited_receive, tracked_send)
        except _BodyTooLargeError:
            pass
        if too_large and not started:
            await self._refuse(scope, receive, send)

    async def _refuse(self, scope: Scope, receive: Receive, send: Send) -> None:
        await JSONResponse({"detail": TOO_LARGE_MESSAGE}, status_code=413)(scope, receive, send)
