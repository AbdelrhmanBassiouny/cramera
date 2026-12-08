"""
The graph views of a recorded scene, by the name of the view each builds.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from cramera_protocol.questions import GraphView
from typing_extensions import List

from cramera_bridge.questions.exceptions import UnknownGraphView
from cramera_bridge.questions.graph.class_diagram import ClassDiagram
from cramera_bridge.questions.graph.views import (
    GraphViewBuilder,
    KinematicTree,
    KnowledgeOverview,
    PlanTree,
    RecordedStatechartView,
)
from cramera_bridge.questions.recorded.knowledge_base import RecordedKnowledge

# %% catalog


@dataclass(frozen=True)
class GraphViews:
    """
    The view builders by the name of the view they build.
    """

    builders: List[GraphViewBuilder] = field(
        default_factory=lambda: [
            KnowledgeOverview(),
            PlanTree(),
            RecordedStatechartView(),
            KinematicTree(),
            ClassDiagram(),
        ]
    )
    """
    The builders.
    """

    def build(self, name: str, knowledge: RecordedKnowledge) -> GraphView:
        """
        :param name: A view name, a :class:`GraphViewName` value.
        :param knowledge: The entities of the recorded scene.
        :return: The view.
        :raises UnknownGraphView: When no builder builds a view of that name.
        """
        for builder in self.builders:
            if builder.view_name().value == name:
                return builder.build(knowledge)
        raise UnknownGraphView(name)
