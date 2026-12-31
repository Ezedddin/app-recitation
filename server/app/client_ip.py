import ipaddress
import logging

from fastapi import Request

from app.config import settings

logger = logging.getLogger(__name__)
_warned = False


def client_ip(request: Request) -> str:
    """The address the per-network limit counts on.

    Anyone can send an `X-Forwarded-For` header, so a proxy header is only
    believed when CLIENT_IP_HEADER names the one our own host sets, and then
    only its last entry — the part our proxy added, not what the client sent.
    Without it we use the address of the connection itself.
    """
    global _warned
    ip = request.client.host if request.client else "unknown"
    if settings.client_ip_header:
        entries = ",".join(request.headers.getlist(settings.client_ip_header)).split(",")
        ip = entries[-1].strip() or ip
    elif "x-forwarded-for" in request.headers and not _warned:
        _warned = True
        logger.warning(
            "Requests arrive through a proxy but CLIENT_IP_HEADER is not set: "
            "all users share one per-network limit. See server/README.md."
        )
    return _network(ip)


def _network(ip: str) -> str:
    """One IPv6 connection owns a whole /64, so count that as one address."""
    try:
        address = ipaddress.ip_address(ip)
    except ValueError:
        return ip
    if address.version == 4:
        return str(address)
    if address.ipv4_mapped:
        return str(address.ipv4_mapped)
    return str(ipaddress.ip_network((address, 64), strict=False))
