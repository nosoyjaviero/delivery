import json
import os

from channels.generic.websocket import AsyncWebsocketConsumer
from channels.routing import ProtocolTypeRouter, URLRouter
from django.core.asgi import get_asgi_application
from django.urls import path

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django_asgi_app = get_asgi_application()


class GraphQLSubscriptionConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        subprotocols = self.scope.get("subprotocols", [])
        chosen = "graphql-ws" if "graphql-ws" in subprotocols else None
        await self.accept(subprotocol=chosen)

    async def receive(self, text_data=None, bytes_data=None):
        if not text_data:
            return
        try:
            data = json.loads(text_data)
        except json.JSONDecodeError:
            return

        msg_type = data.get("type")
        if msg_type == "connection_init":
            await self.send(text_data=json.dumps({"type": "connection_ack"}))
        elif msg_type == "stop":
            await self.send(
                text_data=json.dumps({"id": data.get("id"), "type": "complete"})
            )


application = ProtocolTypeRouter(
    {
        "http": django_asgi_app,
        "websocket": URLRouter(
            [
                path("graphql", GraphQLSubscriptionConsumer.as_asgi()),
                path("graphql/", GraphQLSubscriptionConsumer.as_asgi()),
            ]
        ),
    }
)
