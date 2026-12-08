# Fruit anatomy on the apartment's kitchen table

Fruits of every kind the semantic digital twin models lie on the GARMI apartment's
dining table: apple, orange, avocado, banana, peach, strawberry, tomato, cucumber and
watermelon. Each fruit carries its whole anatomy as semantic annotations: peel, flesh,
core, seeds, pit, citrus segments, seed chamber, pith and stem. The world comes from
CRAM's `experiments.fruit_anatomy.kitchen_table.FruitsOnKitchenTable`.

## Record the scene

Needs ROS 2 with the `iai_garmi_apartment` package, and a CRAM checkout with the
`fruit_anatomy` experiments:

```bash
python -m cramera_bridge.demos.fruit_anatomy            # saves apartment_fruit_anatomy
python -m cramera_bridge.demos.fruit_anatomy --serve    # and keeps it live
```

The recording keeps its world, so the questions desk asks the very world the fruits
were laid out in. The bundle is not committed: the apartment's meshes alone are over
600 MB.

## Ask about the fruits

The questions panel offers ready-made questions once the world holds fruits. Each is a
match pattern over CRAM's own fruit classes:

| Question | Query |
| --- | --- |
| which fruits have a pit? | `a(Fruit)(pit=a(Pit))` |
| show every seed and pit | `a(Seed \| Pit)` |
| which fruits hold no seeds? | `a(Fruit)(seeds=none_is(Seed))` |
| which fruits have a core holding seeds? | `a(Fruit)(core=a(Core), seeds=a(Seed))` |
| show the segments of every citrus fruit | `a(CitrusFruit)(citrus_segments=a(CitrusSegment))` |
| which fruits have a seed chamber? | `a(Fruit)(seed_chamber=a(SeedChamber))` |
| which peels are at least 3 mm thick? | `peel = a(Peel)` then `peel.where(peel.physical_thickness.value.lower >= 0.003)` |
| which fruits are overripe? | `a(Fruit)(ripeness=a(Ripeness)(stage=RipenessStage.OVERRIPE))` |
| which unripe fruits have a pit? | `a(Fruit)(ripeness=a(Ripeness)(stage=RipenessStage.UNRIPE), pit=a(Pit))` |
| which fruits lie on the dining table? | `table = a(DiningTable)` then `a(Fruit)(root=a(Body)(parent_kinematic_structure_entity=table.root))` |

An answer glows in the 3D view and the camera glides onto it. Whatever encloses a
lit part, such as the peel and flesh around a seed, turns into a faint see-through
ghost, so seeds and pits show inside their fruit:

A lit part that encloses others, such as a peel around its flesh and seeds, is cut open
instead: the scene clips its upper half away and lights the part's cut rim, so only the
peel glows while what it encloses keeps its own colours. Asking
`peel.where(peel.physical_thickness.value.lower >= 0.003)` lights the orange's and the
watermelon's peels this way.

![The thick peels, cut open](images/fruit-anatomy/thick-peels.png)

![Seeds and pits lit up inside their fruits](images/fruit-anatomy/seeds-and-pits.png)

## The class diagram

The **Classes** tab draws the classes of the scene's annotations as a UML class
diagram, read from the classes themselves:

- Every class sits below the classes it specializes, and generalizations end in a
  hollow triangle.
- A filled diamond starts at a whole and points to the class of its parts, labelled
  with the field and its multiplicity, for example `seeds [*]` or `pit [0..1]`.
- A dashed open arrow leads from a «mixin» to the «quality» it gives, such as
  `HasRipeness` to `Ripeness`.
- A box lists the qualities its class records, such as an apple's density and
  elasticity or a peel's thickness, and the fields it declares itself.
- The badge counts the scene's annotations of exactly that class.

![The fruit classes as a class diagram](images/fruit-anatomy/class-diagram.png)

Hovering over a class lights up its lineage and the classes of its parts and
qualities. Choosing it also asks for its instances, for example `an(Apple)`, so they
glow in the scene. The legend shows and hides groups, and the search box finds a class.

![Apple's lineage, parts and qualities](images/fruit-anatomy/apple-lineage.png)

## The class diagram follows the query

Each answered query focuses the Classes tab on what it asks about: the classes it names,
the classes of its answers, the specializations leading from those to the named ones, and
the part and quality relationships its attributes follow. The rest dims, and the view
frames the lit classes. Asking `a(Fruit)(pit=a(Pit))` lights `Avocado` and `Peach`, their
path up to `Fruit`, and `HasPit` with its `pit` composition to `Pit`. Hovering or choosing a
class still lights that class's whole lineage instead.

![The diagram after asking which fruits have a pit](images/fruit-anatomy/diagram-follows-query.png)
