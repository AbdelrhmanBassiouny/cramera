"""
Fruits of every kind the semantic digital twin models lie on the apartment's kitchen
table, each with its whole anatomy as semantic annotations: peel, flesh, core, seeds,
pit, segments, seed chamber and stem. The scene is published to the viewer and recorded
with its world, so every part can be asked about and lit up.

The world is CRAM's :class:`~experiments.fruit_anatomy.kitchen_table.FruitsOnKitchenTable`.
Needs ROS 2 with the ``iai_garmi_apartment`` package built, since the apartment is read
from its share directory.

``python -m cramera_bridge.demos.fruit_anatomy [--port N] [--name NAME] [--serve]``
"""

from __future__ import annotations

import argparse
import sys
import threading
from dataclasses import dataclass, field
from enum import StrEnum

from cramera_protocol.live_messages import RecordingSaveRequest, SceneDestination
from experiments.fruit_anatomy.kitchen_table import FruitsOnKitchenTable
from typing_extensions import Sequence

from cramera_bridge.live.server import LIVE_PORT
from cramera_bridge.visualization import LiveVisualization

# %% the scene


class FruitSceneText(StrEnum):
    """
    The names the recording is listed under.
    """

    NAME = "apartment_fruit_anatomy"
    """
    The bundle the recording is saved as unless ``--name`` gives another.
    """

    ENVIRONMENT = "Apartment"
    """
    The environment, as the other apartment scenes name it.
    """

    TASK = "Fruits on the kitchen table, every part of them queryable"
    """
    What the scene shows, as the scene picker labels it.
    """


@dataclass(kw_only=True)
class FruitAnatomyScene:
    """
    Publishes the fruits on the kitchen table to the viewer and saves the recording.
    """

    name: str = FruitSceneText.NAME.value
    """
    The bundle the recording is saved as.
    """

    port: int = LIVE_PORT
    """
    The port the scene is published on.
    """

    environment: FruitsOnKitchenTable = field(default_factory=FruitsOnKitchenTable)
    """
    The apartment and the fruits on its table.
    """

    def record(self, *, serve: bool) -> str:
        """
        Publish the scene, record it and save the recording as a local scene.

        :param serve: Whether to keep publishing the scene live after saving it, until
            the process is interrupted.
        :return: The saved bundle's name.
        """
        world = self.environment.create_world()
        visualization = LiveVisualization(world=world, port=self.port).start()
        world.notify_state_change()
        visualization.publisher.finish_recording()
        run = visualization.publisher.save_recording(
            RecordingSaveRequest(
                name=self.name,
                destination=SceneDestination.LOCAL,
                environment=FruitSceneText.ENVIRONMENT.value,
                task=FruitSceneText.TASK.value,
            )
        )
        if serve:
            threading.Event().wait()
        visualization.stop()
        return run.scene


# %% command line


class FruitSceneArgument(StrEnum):
    """
    The options of the command line.
    """

    NAME = "--name"
    """
    The bundle the recording is saved as.
    """

    PORT = "--port"
    """
    The port the scene is published on.
    """

    SERVE = "--serve"
    """
    Keep publishing the scene live after saving it.
    """


def main(arguments: Sequence[str]) -> str:
    """
    :param arguments: The command line's arguments.
    :return: The saved bundle's name.
    """
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument(FruitSceneArgument.NAME, default=FruitSceneText.NAME.value)
    parser.add_argument(FruitSceneArgument.PORT, type=int, default=LIVE_PORT)
    parser.add_argument(FruitSceneArgument.SERVE, action="store_true")
    parsed = parser.parse_args(arguments)
    return FruitAnatomyScene(name=parsed.name, port=parsed.port).record(
        serve=parsed.serve
    )


if __name__ == "__main__":
    print(main(sys.argv[1:]))
