"""
The class diagram of a recorded scene: the classes of its semantic annotations, the
classes they specialize, the parts each is composed of and the qualities each has, read
from the classes themselves.
"""

from __future__ import annotations

import importlib
from dataclasses import MISSING, dataclass, field
from enum import StrEnum

from cramera_protocol.questions import (
    GraphDetail,
    GraphEdge,
    GraphEdgeKind,
    GraphLayout,
    GraphNode,
    GraphView,
    GraphViewName,
)
from krrood.class_diagrams.class_diagram import WrappedClass
from krrood.class_diagrams.wrapped_field import WrappedField
from krrood.random_events.interval import SimpleInterval
from semantic_digital_twin.semantic_annotations import semantic_annotations
from semantic_digital_twin.semantic_annotations.part_whole.relationship_marker import (
    IsPartWholeRelationship,
)
from semantic_digital_twin.semantic_annotations.qualities.quality import Quality
from semantic_digital_twin.semantic_annotations.qualities.relationship_marker import (
    IsQualityRelationship,
)
from semantic_digital_twin.semantic_annotations.semantic_annotations import (
    Fruit,
    FruitPart,
)
from typing_extensions import Dict, Iterator, List, Optional, Set

from cramera_bridge.questions.graph.views import GraphViewBuilder, LabelledGroup
from cramera_bridge.questions.recorded.knowledge_base import RecordedKnowledge

# %% groups


class ClassGroup(LabelledGroup):
    """
    The colour groups of the class diagram.
    """

    FRUIT = "fruit"
    """
    A kind of fruit.
    """

    FRUIT_PART = "fruit_part"
    """
    An anatomical part of a fruit.
    """

    CAPABILITY = "capability"
    """
    A mixin giving its classes a kind of part or a quality.
    """

    QUALITY = "quality"
    """
    A quality, such as ripeness or a peel's thickness.
    """

    OTHER = "other_class"
    """
    Any other class of the scene, such as furniture.
    """

    @classmethod
    def of_class(cls, diagram_class: type) -> ClassGroup:
        """
        :param diagram_class: A class of the diagram.
        :return: The group it is drawn in.
        """
        if issubclass(diagram_class, Quality):
            return cls.QUALITY
        if issubclass(diagram_class, Fruit):
            return cls.FRUIT
        if issubclass(diagram_class, FruitPart):
            return cls.FRUIT_PART
        if diagram_class.__module__ != semantic_annotations.__name__:
            return cls.CAPABILITY
        return cls.OTHER


class Stereotype(StrEnum):
    """
    The kinds of class the diagram writes above a class's name.
    """

    MIXIN = "mixin"
    """
    A mixin giving the classes it is mixed into a part or a quality.
    """

    QUALITY = "quality"
    """
    A quality of what its bearer describes.
    """

    @classmethod
    def of_group(cls, group: ClassGroup) -> Optional[Stereotype]:
        """
        :param group: The group a class is drawn in.
        :return: The class's stereotype, or None for a plain class.
        """
        return {ClassGroup.CAPABILITY: cls.MIXIN, ClassGroup.QUALITY: cls.QUALITY}.get(
            group
        )


class Multiplicity(StrEnum):
    """
    How many values a field of a class holds, as a class diagram writes it.
    """

    MANY = "*"
    """
    A collection.
    """

    OPTIONAL = "0..1"
    """
    One value or none.
    """

    ONE = "1"
    """
    Exactly one value.
    """

    @classmethod
    def of_field(cls, wrapped_field: WrappedField) -> Multiplicity:
        """
        :param wrapped_field: A field of a class.
        :return: How many values it holds.
        """
        if wrapped_field.is_container:
            return cls.MANY
        if wrapped_field.is_optional:
            return cls.OPTIONAL
        return cls.ONE


VOWELS = "AEIOU"
"""
The letters a class name starts with when its article is ``an``.
"""

# %% the classes


@dataclass(frozen=True)
class DiagramField:
    """
    A part-whole or quality field of a class, as the diagram shows it.
    """

    wrapped_field: WrappedField
    """
    The field.
    """

    def is_part_whole(self) -> bool:
        """
        :return: Whether the field holds parts of the class's instances.
        """
        return IsPartWholeRelationship in self.wrapped_field.field.metadata

    def target(self) -> Optional[type]:
        """
        :return: The class of the field's values, when it is one.
        """
        endpoint = self.wrapped_field.type_endpoint
        return endpoint if isinstance(endpoint, type) else None

    def attribute(self) -> str:
        """
        :return: The field as a class diagram lists it: its name, its class and how many
            values it holds.
        """
        target = self.target()
        multiplicity = Multiplicity.of_field(self.wrapped_field)
        type_name = target.__name__ if target is not None else "?"
        return f"{self.wrapped_field.name}: {type_name} [{multiplicity.value}]"

    def recorded_value(self) -> Optional[str]:
        """
        :return: The value the class records for a quality, with each measured range of
            it, or None for a field without a recorded value.
        """
        default_factory = self.wrapped_field.field.default_factory
        if default_factory is MISSING:
            return None
        quality = default_factory()
        if not isinstance(quality, Quality):
            return None
        ranges = [
            f"{quality_field.name} {MeasuredRange(interval).text()}"
            for quality_field in WrappedClass(clazz=type(quality)).fields
            if isinstance(vars(quality).get(quality_field.name), SimpleInterval)
            for interval in [vars(quality)[quality_field.name]]
        ]
        if not ranges:
            return None
        return f"{self.wrapped_field.name} = " + ", ".join(ranges)


@dataclass(frozen=True)
class MeasuredRange:
    """
    A closed range of measured values.
    """

    interval: SimpleInterval
    """
    The range.
    """

    def text(self) -> str:
        """
        :return: The range, or its one value when both ends are equal.
        """
        lower, upper = self.interval.lower, self.interval.upper
        if lower == upper:
            return self.number(lower)
        return f"{self.number(lower)}–{self.number(upper)}"

    @staticmethod
    def number(value: float) -> str:
        """
        :param value: A measured value in the SI unit its quality documents.
        :return: It with three significant digits.
        """
        return f"{value:.3g}".replace("e+0", "e").replace("e-0", "e-")


@dataclass(frozen=True)
class DiagramClass:
    """
    One class of the diagram and what it declares.
    """

    diagram_class: type
    """
    The class.
    """

    def identity(self) -> str:
        """
        :return: The class's node identity: its module and name.
        """
        return f"{self.diagram_class.__module__}.{self.diagram_class.__qualname__}"

    def own_fields(self) -> List[DiagramField]:
        """
        :return: The part-whole and quality fields the class declares itself, rather
            than inherits.
        """
        declared = vars(self.diagram_class).get("__annotations__", {})
        return [
            DiagramField(wrapped_field)
            for wrapped_field in WrappedClass(clazz=self.diagram_class).fields
            if wrapped_field.name in declared
            and (
                IsPartWholeRelationship in wrapped_field.field.metadata
                or IsQualityRelationship in wrapped_field.field.metadata
            )
        ]

    def relationship_fields(self) -> List[DiagramField]:
        """
        :return: Every part-whole and quality field of the class, inherited ones
            included.
        """
        return [
            DiagramField(wrapped_field)
            for wrapped_field in WrappedClass(clazz=self.diagram_class).fields
            if IsPartWholeRelationship in wrapped_field.field.metadata
            or IsQualityRelationship in wrapped_field.field.metadata
        ]

    def query(self) -> str:
        """
        :return: The query asking for the class's instances, with the article the class
            name reads with.
        """
        article = "an" if self.diagram_class.__name__[0] in VOWELS else "a"
        return f"{article}({self.diagram_class.__name__})"

    def summary(self) -> str:
        """
        :return: The first sentence of the class's docstring.
        """
        docstring = " ".join((self.diagram_class.__doc__ or "").split())
        return docstring.split(". ")[0].rstrip(".")


# %% selection


@dataclass
class ClassSelection:
    """
    Chooses the classes the diagram shows: the scene's annotation classes, their
    ancestors among the semantic annotation classes and the mixins giving them parts,
    and the classes of their parts and qualities.
    """

    shown: Dict[str, type] = field(default_factory=dict)
    """
    The shown classes by their identity.
    """

    def add_scene_class(self, scene_class: type) -> None:
        """
        :param scene_class: The class of one of the scene's annotations.
        """
        for ancestor in scene_class.__mro__:
            if self.is_ontology_class(ancestor):
                self.add(ancestor)

    def add(self, diagram_class: type) -> None:
        """
        :param diagram_class: A class to show, with its parts' and qualities' classes.
        """
        identity = DiagramClass(diagram_class).identity()
        if identity in self.shown:
            return
        self.shown[identity] = diagram_class
        for diagram_field in DiagramClass(diagram_class).relationship_fields():
            target = diagram_field.target()
            if target is not None:
                self.add_scene_class(target)

    @staticmethod
    def is_ontology_class(candidate: type) -> bool:
        """
        :param candidate: A class in the ancestry of a scene class.
        :return: Whether the diagram shows it: a semantic annotation class, a quality, or
            a mixin declaring a part-whole or quality field of its own.
        """
        if candidate.__module__ == semantic_annotations.__name__:
            return True
        if issubclass(candidate, Quality):
            return True
        return bool(DiagramClass(candidate).own_fields())


# %% the view


@dataclass(frozen=True)
class ClassDiagram(GraphViewBuilder):
    """
    The classes of the scene's annotations as a class diagram.
    """

    def view_name(self) -> GraphViewName:
        return GraphViewName.CLASSES

    def build(self, knowledge: RecordedKnowledge) -> GraphView:
        counts = self.instance_counts(knowledge)
        selection = ClassSelection()
        for class_path in counts:
            selection.add_scene_class(self.load(class_path))
        classes = [DiagramClass(shown) for shown in selection.shown.values()]
        return GraphView(
            view=self.view_name(),
            nodes=[self.node(diagram_class, counts) for diagram_class in classes],
            edges=list(self.edges(classes, selection)),
            details={
                diagram_class.identity(): self.detail(diagram_class)
                for diagram_class in classes
            },
            legend=ClassGroup.legend(),
            layout=GraphLayout.HIERARCHY,
            empty="This scene records no semantic annotations.",
        )

    @staticmethod
    def instance_counts(knowledge: RecordedKnowledge) -> Dict[str, int]:
        """
        :param knowledge: The entities of the recorded scene.
        :return: How many of the scene's annotations each class has, by class path.
        """
        counts: Dict[str, int] = {}
        for annotation in knowledge.bundle.scene.annotations or []:
            counts[annotation.class_path] = counts.get(annotation.class_path, 0) + 1
        return counts

    @staticmethod
    def load(class_path: str) -> type:
        """
        :param class_path: A class named by its module and name, ``module.Class``.
        :return: The class.
        """
        module, name = class_path.rsplit(".", 1)
        return vars(importlib.import_module(module))[name]

    def node(self, diagram_class: DiagramClass, counts: Dict[str, int]) -> GraphNode:
        """
        :param diagram_class: A shown class.
        :param counts: How many annotations each class has, by class path.
        :return: Its node, listing the attributes it shows.
        """
        group = ClassGroup.of_class(diagram_class.diagram_class)
        stereotype = Stereotype.of_group(group)
        return GraphNode(
            identifier=diagram_class.identity(),
            label=diagram_class.diagram_class.__name__,
            group=group.value,
            stereotype=stereotype.value if stereotype is not None else None,
            title=diagram_class.summary(),
            kind=diagram_class.identity(),
            query=diagram_class.query(),
            attributes=list(self.attributes(diagram_class)),
            instances=counts.get(diagram_class.identity(), 0),
        )

    @staticmethod
    def attributes(diagram_class: DiagramClass) -> Iterator[str]:
        """
        :param diagram_class: A shown class.
        :return: The quality values it records, then the fields it declares.
        """
        own_fields = diagram_class.own_fields()
        for diagram_field in own_fields:
            recorded = diagram_field.recorded_value()
            if recorded is not None:
                yield recorded
        for diagram_field in own_fields:
            if diagram_field.recorded_value() is None:
                yield diagram_field.attribute()

    def edges(
        self, classes: List[DiagramClass], selection: ClassSelection
    ) -> Iterator[GraphEdge]:
        """
        :param classes: The shown classes.
        :param selection: The shown classes by identity.
        :return: Each class's generalizations to its nearest shown ancestors, and its
            compositions and quality associations where the diagram first shows them.
        """
        for diagram_class in classes:
            for base in self.nearest_shown_ancestors(
                diagram_class.diagram_class, selection
            ):
                yield GraphEdge(
                    source=diagram_class.identity(),
                    destination=DiagramClass(base).identity(),
                    kind=GraphEdgeKind.GENERALIZATION,
                )
            yield from self.relationship_edges(diagram_class, selection)

    def relationship_edges(
        self, diagram_class: DiagramClass, selection: ClassSelection
    ) -> Iterator[GraphEdge]:
        """
        :param diagram_class: A shown class.
        :param selection: The shown classes by identity.
        :return: An edge for every part-whole and quality field the class has and none of
            its shown ancestors has; a redeclared field already drawn is not drawn again.
        """
        inherited: Set[str] = {
            diagram_field.wrapped_field.name
            for base in self.nearest_shown_ancestors(
                diagram_class.diagram_class, selection
            )
            for diagram_field in DiagramClass(base).relationship_fields()
        }
        for diagram_field in diagram_class.relationship_fields():
            target = diagram_field.target()
            if diagram_field.wrapped_field.name in inherited or target is None:
                continue
            multiplicity = Multiplicity.of_field(diagram_field.wrapped_field)
            yield GraphEdge(
                source=diagram_class.identity(),
                destination=DiagramClass(target).identity(),
                kind=(
                    GraphEdgeKind.COMPOSITION
                    if diagram_field.is_part_whole()
                    else GraphEdgeKind.ASSOCIATION
                ),
                label=f"{diagram_field.wrapped_field.name} [{multiplicity.value}]",
            )

    @staticmethod
    def nearest_shown_ancestors(
        diagram_class: type, selection: ClassSelection
    ) -> List[type]:
        """
        :param diagram_class: A shown class.
        :param selection: The shown classes by identity.
        :return: The shown classes it specializes with no shown class in between.
        """
        nearest: List[type] = []
        pending = list(diagram_class.__bases__)
        visited: Set[type] = set()
        while pending:
            base = pending.pop(0)
            if base in visited:
                continue
            visited.add(base)
            if DiagramClass(base).identity() in selection.shown:
                nearest.append(base)
                continue
            pending.extend(base.__bases__)
        return [
            base
            for base in nearest
            if not any(
                other is not base and issubclass(other, base) for other in nearest
            )
        ]

    @staticmethod
    def detail(diagram_class: DiagramClass) -> GraphDetail:
        """
        :param diagram_class: A shown class.
        :return: What the detail panel says about it.
        """
        return GraphDetail(
            label=diagram_class.diagram_class.__name__,
            group=ClassGroup.of_class(diagram_class.diagram_class).value,
            lines=[
                line
                for line in (
                    diagram_class.summary(),
                    diagram_class.identity(),
                    f"Click to ask {diagram_class.query()}",
                )
                if line
            ],
        )
