"""
The ready-made questions about fruits and their anatomy: which fruits have a pit, seeds,
segments or a seed chamber, how ripe they are and how thick their peel is, each a match
pattern over the semantic digital twin's own fruit classes.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum

from typing_extensions import List

from cramera_bridge.questions.presets import Preset

# %% questions


class FruitQuestion(Enum):
    """
    One ready-made question about fruits: its text and the query answering it.
    """

    STONE_FRUITS = (
        "which fruits have a pit?",
        "a(Fruit)(pit=a(Pit))",
    )
    """
    The fruits with a stone at their centre.
    """

    SEEDS_AND_PITS = (
        "show every seed and pit",
        "a(Seed | Pit)",
    )
    """
    Every part a fruit grows from.
    """

    SEEDLESS = (
        "which fruits hold no seeds?",
        "a(Fruit)(seeds=none_is(Seed))",
    )
    """
    The fruits none of whose parts is a seed.
    """

    CORED_WITH_SEEDS = (
        "which fruits have a core holding seeds?",
        "a(Fruit)(core=a(Core), seeds=a(Seed))",
    )
    """
    The fruits with a core and seeds, such as apples.
    """

    CITRUS_SEGMENTS = (
        "show the segments of every citrus fruit",
        "a(CitrusFruit)(citrus_segments=a(CitrusSegment))",
    )
    """
    The citrus fruits, through their segments.
    """

    SEED_CHAMBERS = (
        "which fruits have a seed chamber?",
        "a(Fruit)(seed_chamber=a(SeedChamber))",
    )
    """
    The fruits whose seeds sit in a chamber, such as tomatoes and cucumbers.
    """

    PEELS = (
        "show every peel",
        "a(Peel)",
    )
    """
    The outer covering of every fruit.
    """

    THICK_PEELS = (
        "which peels are at least 3 mm thick?",
        "peel = a(Peel)\npeel.where(peel.physical_thickness.value.lower >= 0.003)",
    )
    """
    The peels whose recorded thickness starts at three millimetres.
    """

    OVERRIPE = (
        "which fruits are overripe?",
        "a(Fruit)(ripeness=a(Ripeness)(stage=RipenessStage.OVERRIPE))",
    )
    """
    The fruits past their ripeness.
    """

    UNRIPE_WITH_PIT = (
        "which unripe fruits have a pit?",
        "a(Fruit)(ripeness=a(Ripeness)(stage=RipenessStage.UNRIPE), pit=a(Pit))",
    )
    """
    The stone fruits not yet ripe.
    """

    ON_THE_TABLE = (
        "which fruits lie on the dining table?",
        (
            "table = a(DiningTable)\n"
            "a(Fruit)(root=a(Body)(parent_kinematic_structure_entity=table.root))"
        ),
    )
    """
    The fruits resting on a dining table.
    """

    @property
    def text(self) -> str:
        """
        The question as its button shows it.
        """
        return self.value[0]

    @property
    def code(self) -> str:
        """
        The query answering it.
        """
        return self.value[1]


@dataclass(frozen=True)
class FruitQuestions:
    """
    The ready-made questions about a world holding fruits.
    """

    def presets(self) -> List[Preset]:
        """
        :return: One preset per :class:`FruitQuestion`.
        """
        return [Preset(question.text, question.code) for question in FruitQuestion]
