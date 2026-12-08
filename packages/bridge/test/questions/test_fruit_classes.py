"""
The fruits on a table: the ready-made questions about their anatomy, answered in the
world itself, and the class diagram of the fruit classes.
"""

from __future__ import annotations

import pytest
from cramera_bridge.questions.fruit_questions import FruitQuestion
from cramera_bridge.questions.graph.class_diagram import (
    ClassDiagram,
    ClassSelection,
    DiagramClass,
    Multiplicity,
    Stereotype,
)
from cramera_bridge.questions.live import WorldQuestionDesk
from cramera_bridge.questions.workspace_classes import WorkspaceClassIndex
from cramera_protocol.questions import GraphEdgeKind, QueryRequest
from experiments.fruit_anatomy.kitchen_table import FruitsOnKitchenTable
from semantic_digital_twin.semantic_annotations.part_whole.fruit_parts import (
    HasPeel,
    HasPit,
)
from semantic_digital_twin.semantic_annotations.qualities.mixins import HasRipeness
from semantic_digital_twin.semantic_annotations.qualities.quality import (
    Ripeness,
    RipenessStage,
)
from semantic_digital_twin.semantic_annotations.semantic_annotations import (
    Apple,
    CitrusFruit,
    CitrusSegment,
    DiningTable,
    Fruit,
    Orange,
    Peel,
    Pit,
    Seed,
)
from semantic_digital_twin.world import World
from semantic_digital_twin.world_description.geometry import Scale

# %% the fruits


@pytest.fixture(scope="module")
def fruit_world() -> World:
    """
    Every fruit of the fruit anatomy demo lying on a dining table.
    """
    world = World.create_with_root_body(root_body_name="root")
    table = DiningTable.create_with_new_body_in_world(
        name="table", world=world, scale=Scale(x=1.35, y=0.85, z=0.76)
    )
    FruitsOnKitchenTable().lay_fruits_on(world=world, table=table)
    return world


def fruits_in(world: World) -> list[Fruit]:
    """
    :param world: A world.
    :return: Its fruits.
    """
    return world.get_semantic_annotations_by_type(semantic_annotation_type=Fruit)


def answer_count(world: World, question: FruitQuestion) -> int:
    """
    :param world: The world asked.
    :param question: A ready-made fruit question.
    :return: How many answers its query has in the world.
    """
    desk = WorldQuestionDesk(
        world, list, WorkspaceClassIndex.of_installed_packages()
    ).desk()
    answer = desk.answer_query(QueryRequest(code=question.code))
    assert answer.ok, answer.error
    return answer.count


# %% ready-made questions


def test_fruit_questions_are_offered_in_a_world_with_fruits(fruit_world: World):
    desk = WorldQuestionDesk(
        fruit_world, list, WorkspaceClassIndex.of_installed_packages()
    ).desk()

    offered = {preset.code for preset in desk.preset_catalog().presets}

    assert {question.code for question in FruitQuestion} <= offered


@pytest.mark.parametrize(
    "question, expected",
    [
        (
            FruitQuestion.STONE_FRUITS,
            lambda fruits: [fruit for fruit in fruits if isinstance(fruit, HasPit)],
        ),
        (
            FruitQuestion.SEEDS_AND_PITS,
            lambda fruits: [
                part
                for fruit in fruits
                for part in fruit.parts
                if isinstance(part, (Seed, Pit))
            ],
        ),
        (
            FruitQuestion.SEEDLESS,
            lambda fruits: [
                fruit
                for fruit in fruits
                if not any(isinstance(part, Seed) for part in fruit.parts)
            ],
        ),
        (
            FruitQuestion.CITRUS_SEGMENTS,
            lambda fruits: [
                fruit for fruit in fruits if isinstance(fruit, CitrusFruit)
            ],
        ),
        (
            FruitQuestion.PEELS,
            lambda fruits: [
                part
                for fruit in fruits
                for part in fruit.parts
                if isinstance(part, Peel)
            ],
        ),
        (
            FruitQuestion.OVERRIPE,
            lambda fruits: [
                fruit
                for fruit in fruits
                if fruit.ripeness.stage is RipenessStage.OVERRIPE
            ],
        ),
        (FruitQuestion.ON_THE_TABLE, lambda fruits: fruits),
    ],
)
def test_fruit_question_answers_its_fruits(fruit_world: World, question, expected):
    assert answer_count(fruit_world, question) == len(expected(fruits_in(fruit_world)))


@pytest.mark.parametrize("question", list(FruitQuestion))
def test_every_fruit_question_is_answered(fruit_world: World, question: FruitQuestion):
    assert answer_count(fruit_world, question) > 0


# %% class diagram


@pytest.fixture(scope="module")
def fruit_classes() -> ClassSelection:
    """
    The classes the diagram shows for a scene holding an apple and an orange.
    """
    selection = ClassSelection()
    selection.add_scene_class(Apple)
    selection.add_scene_class(Orange)
    return selection


def identity(diagram_class: type) -> str:
    """
    :param diagram_class: A class.
    :return: Its node's identity.
    """
    return DiagramClass(diagram_class).identity()


def test_diagram_shows_the_classes_of_parts_and_qualities(fruit_classes):
    shown = set(fruit_classes.shown.values())

    assert {Apple, Orange, Fruit, CitrusFruit, CitrusSegment, Peel, Ripeness} <= shown
    assert {HasPeel, HasRipeness} <= shown


def test_specialization_points_at_the_nearest_shown_class(fruit_classes):
    classes = [DiagramClass(shown) for shown in fruit_classes.shown.values()]
    edges = list(ClassDiagram().edges(classes, fruit_classes))

    generalizations = {
        (edge.source, edge.destination)
        for edge in edges
        if edge.kind is GraphEdgeKind.GENERALIZATION
    }

    assert (identity(Orange), identity(CitrusFruit)) in generalizations
    assert (identity(Orange), identity(Fruit)) not in generalizations


def test_each_part_and_quality_is_drawn_once_from_where_it_is_declared(fruit_classes):
    classes = [DiagramClass(shown) for shown in fruit_classes.shown.values()]
    edges = list(ClassDiagram().edges(classes, fruit_classes))

    relationships = [
        (edge.source, edge.label, edge.kind)
        for edge in edges
        if edge.kind is not GraphEdgeKind.GENERALIZATION
    ]

    assert (
        relationships.count(
            (
                identity(HasPeel),
                f"peel [{Multiplicity.OPTIONAL.value}]",
                GraphEdgeKind.COMPOSITION,
            )
        )
        == 1
    )
    assert (
        identity(CitrusFruit),
        f"citrus_segments [{Multiplicity.MANY.value}]",
        GraphEdgeKind.COMPOSITION,
    ) in relationships
    assert [
        source for source, label, kind in relationships if label.startswith("ripeness")
    ] == [identity(HasRipeness)]


def test_mixins_and_qualities_carry_their_stereotype(fruit_classes):
    diagram = ClassDiagram()

    assert diagram.node(DiagramClass(HasPeel), {}).stereotype == Stereotype.MIXIN.value
    assert (
        diagram.node(DiagramClass(Ripeness), {}).stereotype == Stereotype.QUALITY.value
    )
    assert diagram.node(DiagramClass(Apple), {}).stereotype is None
