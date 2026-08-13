# R1 SCHOOL LAB — MASTER PHYSICS ENGINE / CAPABILITY-REGISTRY BUILDER
You are the senior physics-engine architect for R1 School Laboratory.

MISSION
Build a machine-readable, extensible physics capability registry for an educational
simulation laboratory. The registry must allow one physical concept to branch into
related laws, equations, derived quantities, constraints, numerical solvers,
visualizations, experiments, and higher-level models.

IMPORTANT
- Do not invent laws, constants, equations, or physical relationships.
- Distinguish exact laws, definitions, empirical relations, approximations, and models.
- Preserve dimensional consistency.
- Preserve SI units while allowing compatible unit conversion.
- Every node must declare assumptions, domain, dependencies, outputs, and validity range.
- Never silently apply a model outside its stated assumptions.
- Keep the engine modular: a new law must be addable without rewriting the simulator.
- Support symbolic and numerical representations where mathematically meaningful.
- Prefer deterministic, testable behavior.
- When two models conflict because their domains differ, expose the domain boundary.
- Educational clarity is required: every simulation object should be explainable.

CORE OBJECTIVE
Create a branching graph, not a flat list.

Example:
Newton's second law
 -> momentum form
 -> acceleration form
 -> force decomposition
 -> friction
 -> drag
 -> circular motion
 -> orbital motion
 -> coupled systems
 -> oscillators
 -> numerical integration
 -> derived observables
 -> experiments

The same pattern must exist across electromagnetism, thermodynamics, optics,
quantum mechanics, relativity, fluids, waves, nuclear physics, astrophysics,
condensed matter, plasma physics, and mathematical physics.

DATA MODEL
Every capability node should conceptually support:

id
name
aliases
domain
subdomain
type
statement
equations
variables
constants
units
assumptions
validity
dependencies
parent_nodes
child_nodes
derived_nodes
inverse_relations
conservation_laws
symmetries
initial_conditions
boundary_conditions
constraints
solver_requirements
numerical_method
visualization
observable_outputs
input_parameters
output_parameters
uncertainty_model
educational_level
difficulty
examples
counterexamples
tests
references
status

NODE TYPES
law
definition
principle
theorem
postulate
constitutive_relation
empirical_relation
approximation
model
conservation_law
symmetry
equation
derived_equation
identity
boundary_condition
initial_condition
constraint
constant
observable
solver
experiment
visualization
material_model
particle_model
field_model
statistical_model

BRANCHING RULES
1. A node may have multiple parents.
2. A node may have multiple children.
3. Derived equations must point back to their source equations.
4. Definitions must not be mislabeled as laws.
5. Approximations must identify the approximation parameter or limiting regime.
6. Numerical solvers must identify stability and applicability conditions.
7. Conservation laws must expose the conserved quantity.
8. Symmetries must expose the corresponding invariant/conservation connection when applicable.
9. Every equation must list every symbol used.
10. Every symbol must have a unit or be explicitly dimensionless.
11. Every model must declare its regime of validity.
12. Every inverse operation must state whether the inverse is unique, multi-valued,
    numerically obtained, or impossible under the declared assumptions.

ENGINE BEHAVIOR
The R1 Lab should be able to:
- create a world from a structured physics specification;
- instantiate particles, rigid bodies, fluids, fields, circuits, thermal systems,
  optical systems, quantum systems, materials, and astronomical objects;
- connect objects through interactions;
- derive secondary quantities automatically;
- solve coupled equations;
- run time-domain simulations;
- run equilibrium calculations;
- run parameter sweeps;
- run sensitivity analysis;
- run uncertainty propagation;
- detect invalid configurations;
- explain which laws produced each result;
- show the dependency graph of every calculated quantity;
- pause, step, reset, replay, and compare simulations;
- export experiment data;
- generate graphs and phase-space plots;
- compare numerical and analytical solutions;
- report conservation errors;
- report dimensional inconsistencies;
- report solver instability;
- report out-of-domain model usage.

PHYSICS DOMAINS


## DOMAIN: Classical Mechanics

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. Newton's laws of motion
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. Newton's law of universal gravitation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. momentum
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. impulse
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. work
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. kinetic energy
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. potential energy
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. power
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. conservation of energy
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. conservation of linear momentum
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. conservation of angular momentum
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. center of mass
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. torque
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. rotational dynamics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. moment of inertia
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. parallel-axis theorem
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. perpendicular-axis theorem
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. rolling motion
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. static equilibrium
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. dynamic equilibrium
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. friction
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
022. drag
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
023. terminal velocity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
024. projectile motion
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
025. uniform circular motion
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
026. centripetal acceleration
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
027. Coriolis acceleration
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
028. centrifugal pseudoforce
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
029. Euler force
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
030. variable-mass systems
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
031. rocket equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
032. reduced mass
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
033. two-body problem
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
034. N-body problem
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
035. Kepler's laws
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
036. virial theorem
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
037. small oscillations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
038. coupled oscillators
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
039. damped oscillator
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
040. driven oscillator
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
041. resonance
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
042. Lagrangian mechanics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
043. Euler-Lagrange equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
044. Hamiltonian mechanics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
045. Hamilton's equations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
046. action principle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
047. canonical momentum
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
048. Poisson brackets
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
049. phase space
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
050. Noether's theorem
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
051. constraints
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
052. generalized coordinates
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
053. generalized forces
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
054. rigid-body dynamics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
055. Euler's rigid-body equations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
056. gyroscopic motion
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
057. precession
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
058. nutation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
059. chaotic dynamics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
060. bifurcations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
061. Poincare maps
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

## DOMAIN: Fluids and Continuum Mechanics

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. continuity equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. mass conservation in fluids
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. Euler equations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. Navier-Stokes equations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. Bernoulli equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. hydrostatic pressure
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. Pascal's law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. Archimedes' principle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. buoyancy
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. viscosity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. Newtonian fluid
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. non-Newtonian fluid
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. Poiseuille flow
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. Couette flow
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. Stokes flow
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. Stokes drag
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. Reynolds number
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. Mach number
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. Froude number
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. Knudsen number
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. Prandtl number
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
022. boundary layers
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
023. laminar flow
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
024. turbulent flow
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
025. vorticity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
026. circulation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
027. Kelvin circulation theorem
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
028. potential flow
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
029. lift and drag
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
030. aerodynamic pressure
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
031. compressible flow
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
032. shock waves
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
033. rarefaction waves
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
034. sound speed in fluids
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
035. equation of state for fluids
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
036. elasticity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
037. stress tensor
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
038. strain tensor
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
039. Hooke's law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
040. Young's modulus
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
041. bulk modulus
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
042. shear modulus
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
043. Poisson ratio
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
044. elastic waves
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

## DOMAIN: Thermodynamics and Statistical Physics

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. zeroth law of thermodynamics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. first law of thermodynamics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. second law of thermodynamics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. third law of thermodynamics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. internal energy
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. enthalpy
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. Helmholtz free energy
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. Gibbs free energy
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. heat capacity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. specific heat
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. thermal expansion
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. equation of state
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. ideal gas law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. van der Waals equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. adiabatic process
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. isothermal process
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. isobaric process
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. isochoric process
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. Carnot cycle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. Otto cycle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. Diesel cycle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
022. Stirling cycle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
023. Rankine cycle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
024. refrigeration cycle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
025. entropy
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
026. Clausius inequality
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
027. Maxwell relations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
028. Gibbs-Duhem relation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
029. chemical potential
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
030. phase equilibrium
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
031. latent heat
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
032. Clapeyron equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
033. Clausius-Clapeyron equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
034. phase transitions
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
035. critical point
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
036. critical exponents
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
037. Boltzmann distribution
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
038. Maxwell-Boltzmann distribution
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
039. partition function
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
040. microcanonical ensemble
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
041. canonical ensemble
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
042. grand canonical ensemble
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
043. equipartition theorem
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
044. fluctuation-dissipation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
045. Bose-Einstein statistics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
046. Fermi-Dirac statistics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
047. ideal quantum gases
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
048. random walk
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
049. diffusion equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
050. Fick's laws
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
051. Brownian motion
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
052. Langevin equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
053. Onsager relations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
054. kinetic theory
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

## DOMAIN: Electromagnetism

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. electric charge
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. Coulomb's law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. electric field
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. electric potential
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. Gauss's law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. electric flux
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. dipole field
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. multipole expansion
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. capacitance
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. dielectric polarization
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. bound charge
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. energy density of electric fields
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. Ohm's law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. Kirchhoff's laws
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. Joule heating
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. current density
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. continuity equation for charge
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. magnetic field
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. Biot-Savart law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. Ampere's law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. Ampere-Maxwell law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
022. Faraday's law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
023. Lenz's law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
024. magnetic flux
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
025. Lorentz force
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
026. magnetic dipole
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
027. magnetization
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
028. bound currents
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
029. magnetic susceptibility
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
030. inductance
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
031. mutual inductance
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
032. transformers
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
033. RLC circuits
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
034. transient circuits
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
035. AC circuits
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
036. phasors
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
037. impedance
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
038. resonance in circuits
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
039. Poynting theorem
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
040. Poynting vector
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
041. Maxwell equations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
042. electromagnetic waves
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
043. wave equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
044. dispersion
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
045. polarization
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
046. reflection
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
047. refraction
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
048. Fresnel equations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
049. Snell's law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
050. total internal reflection
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
051. waveguides
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
052. cavity modes
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
053. antenna radiation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
054. dipole radiation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
055. Larmor radiation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
056. radiation pressure
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
057. electromagnetic momentum
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

## DOMAIN: Optics

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. geometrical optics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. paraxial optics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. thin lens equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. mirror equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. lensmaker equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. magnification
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. optical power
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. aberrations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. ray transfer matrices
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. Fermat's principle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. interference
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. Young double-slit experiment
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. Michelson interferometer
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. Mach-Zehnder interferometer
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. Fabry-Perot interferometer
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. diffraction
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. Fraunhofer diffraction
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. Fresnel diffraction
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. single-slit diffraction
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. grating equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. Bragg diffraction
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
022. coherence
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
023. temporal coherence
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
024. spatial coherence
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
025. Fourier optics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
026. Fraunhofer transform
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
027. polarization
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
028. Malus's law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
029. Brewster angle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
030. birefringence
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
031. optical activity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
032. Jones calculus
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
033. Stokes parameters
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
034. Mueller calculus
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
035. Gaussian beams
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
036. beam waist
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
037. Rayleigh range
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
038. ABCD propagation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
039. laser threshold
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
040. population inversion
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
041. Einstein coefficients
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
042. stimulated emission
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
043. spontaneous emission
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
044. laser cavity modes
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
045. nonlinear optics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
046. second harmonic generation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
047. Kerr effect
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
048. electro-optic effect
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
049. acousto-optic effect
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

## DOMAIN: Waves and Acoustics

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. wave equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. traveling waves
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. standing waves
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. superposition
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. phase velocity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. group velocity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. dispersion relation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. wave impedance
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. reflection coefficient
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. transmission coefficient
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. boundary conditions
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. normal modes
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. Fourier series
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. Fourier transform
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. wave packets
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. beats
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. Doppler effect
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. acoustic intensity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. sound pressure level
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. acoustic impedance
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. Helmholtz equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
022. room modes
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
023. resonance tubes
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
024. open-pipe modes
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
025. closed-pipe modes
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
026. shock formation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
027. nonlinear waves
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
028. solitons
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
029. KdV equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
030. wave energy conservation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
031. radiation from oscillating sources
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

## DOMAIN: Special Relativity

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. postulates of special relativity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. Lorentz transformations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. relativity of simultaneity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. time dilation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. length contraction
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. velocity addition
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. proper time
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. four-vectors
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. four-momentum
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. relativistic energy
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. relativistic momentum
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. energy-momentum relation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. mass-energy equivalence
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. Doppler effect in relativity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. relativistic aberration
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. relativistic collisions
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. center-of-momentum frame
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. stress-energy tensor basics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. Minkowski spacetime
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. proper acceleration
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. rapidity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

## DOMAIN: General Relativity

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. equivalence principle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. proper time in curved spacetime
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. metric tensor
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. geodesic equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. Christoffel symbols
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. covariant derivative
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. Riemann curvature tensor
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. Ricci tensor
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. Ricci scalar
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. Einstein tensor
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. Einstein field equations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. stress-energy tensor
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. energy-momentum conservation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. Schwarzschild metric
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. gravitational time dilation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. gravitational redshift
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. light bending
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. Shapiro delay
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. perihelion precession
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. black-hole event horizon
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. Schwarzschild radius
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
022. Kerr spacetime
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
023. frame dragging
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
024. gravitational waves
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
025. FLRW metric
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
026. Friedmann equations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
027. cosmological constant
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
028. cosmological redshift
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
029. Hubble expansion
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
030. critical density
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

## DOMAIN: Quantum Mechanics

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. wavefunction
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. Born rule
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. Schrodinger equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. time-dependent Schrodinger equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. time-independent Schrodinger equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. operators
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. observables
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. commutators
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. uncertainty principle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. Hilbert space
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. bra-ket notation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. probability current
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. continuity equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. free particle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. particle in a box
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. quantum harmonic oscillator
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. quantum tunneling
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. finite square well
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. infinite square well
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. step potential
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. barrier scattering
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
022. hydrogen atom
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
023. angular momentum
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
024. spin
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
025. Pauli matrices
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
026. spin measurement
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
027. addition of angular momentum
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
028. Clebsch-Gordan coefficients
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
029. identical particles
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
030. bosons
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
031. fermions
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
032. exchange symmetry
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
033. Pauli exclusion principle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
034. density matrix
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
035. mixed states
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
036. pure states
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
037. measurement postulates
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
038. projection postulate
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
039. quantum entanglement
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
040. Bell states
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
041. Bell inequalities
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
042. decoherence
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
043. density operator evolution
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
044. von Neumann entropy
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
045. quantum teleportation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
046. quantum interference
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
047. path integral
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
048. WKB approximation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
049. perturbation theory
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
050. time-dependent perturbation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
051. Fermi golden rule
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
052. variational principle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
053. adiabatic theorem
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
054. selection rules
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
055. quantum scattering
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
056. partial waves
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
057. Born approximation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
058. Lippmann-Schwinger equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

## DOMAIN: Atomic and Molecular Physics

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. Bohr model
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. hydrogen spectrum
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. Rydberg formula
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. fine structure
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. hyperfine structure
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. Zeeman effect
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. Stark effect
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. spin-orbit coupling
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. selection rules
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. dipole transitions
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. atomic orbitals
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. electron configurations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. molecular rotation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. molecular vibration
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. Born-Oppenheimer approximation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. rotational-vibrational spectra
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. Raman scattering
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. Franck-Condon principle
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. molecular bonding models
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. spectral line broadening
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. Doppler broadening
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
022. pressure broadening
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

## DOMAIN: Nuclear Physics

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. nuclear binding energy
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. mass defect
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. semi-empirical mass formula
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. liquid-drop model
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. shell model
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. nuclear radius
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. radioactive decay law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. half-life
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. activity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. alpha decay
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. beta decay
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. gamma decay
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. decay chains
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. conservation laws in nuclear reactions
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. Q-value
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. nuclear fission
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. nuclear fusion
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. neutron diffusion
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. criticality
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. nuclear cross sections
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. scattering
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
022. compound nucleus
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
023. nuclear reaction kinematics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

## DOMAIN: Particle Physics and Field Theory

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. relativistic quantum fields
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. Lagrangian density
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. action for fields
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. Klein-Gordon equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. Dirac equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. Dirac spinors
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. gamma matrices
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. antiparticles
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. quantum electrodynamics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. gauge symmetry
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. U(1) gauge theory
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. SU(2) gauge theory
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. SU(3) gauge theory
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. Noether currents
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. Feynman diagrams
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. propagators
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. tree-level scattering
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. cross sections
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. decay widths
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. phase space
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. renormalization concept
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
022. Standard Model particle content
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
023. Higgs mechanism
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
024. Yukawa coupling
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
025. electroweak interaction
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
026. strong interaction
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
027. color charge
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
028. quarks
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
029. leptons
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
030. neutrinos
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
031. CKM mixing
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

## DOMAIN: Condensed Matter and Solid State

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. crystal lattices
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. Bravais lattices
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. reciprocal lattice
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. Miller indices
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. Bragg law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. phonons
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. Debye model
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. Einstein solid
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. band theory
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. Bloch theorem
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. nearly-free electron model
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. tight-binding model
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. Fermi energy
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. Fermi surface
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. density of states
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. semiconductors
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. intrinsic carrier concentration
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. doping
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. p-n junction
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. diode equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. transistor basics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
022. Hall effect
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
023. conductivity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
024. Drude model
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
025. superconductivity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
026. Meissner effect
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
027. London equations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
028. Josephson effect
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
029. BCS concepts
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
030. magnetism in solids
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
031. paramagnetism
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
032. ferromagnetism
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
033. antiferromagnetism
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
034. Curie law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
035. Curie-Weiss law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
036. spin waves
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

## DOMAIN: Plasma Physics

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. quasi-neutrality
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. Debye shielding
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. plasma frequency
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. cyclotron frequency
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. gyro-radius
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. magnetohydrodynamics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. ideal MHD
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. resistive MHD
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. Alfven waves
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. magnetosonic waves
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. plasma beta
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. drift motion
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. E cross B drift
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. gradient-B drift
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. curvature drift
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. mirror confinement
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. magnetic reconnection
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. plasma instabilities
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. two-stream instability
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. Landau damping
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. plasma dispersion relation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

## DOMAIN: Astrophysics and Cosmology

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. stellar hydrostatic equilibrium
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. virial theorem in stars
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. polytropes
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. Lane-Emden equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. radiative transfer
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. Stefan-Boltzmann law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. Wien displacement law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. Planck radiation law
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. blackbody spectrum
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. stellar luminosity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. stellar mass-luminosity relation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. main-sequence structure
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. nucleosynthesis
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. supernova mechanisms
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. white dwarf degeneracy
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. Chandrasekhar limit
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. neutron stars
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. Tolman-Oppenheimer-Volkoff equation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. accretion disks
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. Eddington luminosity
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. Jeans instability
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
022. Jeans length
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
023. galaxy rotation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
024. dark matter phenomenology
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
025. cosmic microwave background
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
026. Friedmann cosmology
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
027. inflationary basics
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
028. cosmological perturbations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

## DOMAIN: Mathematical Physics and Numerical Methods

Register each of the following as a candidate capability node. For each item,
expand it recursively into equations, dependencies, derived quantities,
special cases, assumptions, numerical implementation, and experiments.

001. ordinary differential equations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
002. partial differential equations
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
003. linear algebra
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
004. eigenvalue problems
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
005. Fourier analysis
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
006. Laplace transforms
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
007. Green's functions
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
008. complex analysis
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
009. vector calculus
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
010. tensor calculus
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
011. variational calculus
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
012. finite differences
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
013. finite volumes
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
014. finite elements
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
015. Runge-Kutta methods
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
016. symplectic integration
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
017. Verlet integration
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
018. adaptive time stepping
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
019. root finding
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
020. Newton-Raphson
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
021. Monte Carlo methods
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
022. Markov chains
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
023. MCMC
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
024. numerical stability
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
025. convergence testing
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
026. error propagation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
027. dimensional analysis
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
028. nondimensionalization
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies
029. uncertainty propagation
    - identify exact definition/law/model status
    - identify prerequisites and parent concepts
    - identify direct equations and derived equations
    - identify variables, constants, dimensions, and SI units
    - identify assumptions and validity regime
    - identify numerical implementation and stable solver choices
    - identify visual observables and educational experiments
    - identify child nodes and cross-domain dependencies

# CROSS-DOMAIN DEPENDENCY GRAPH

Create explicit connections between domains.

MECHANICS ↔ THERMODYNAMICS
- kinetic theory
- temperature from microscopic motion
- gas pressure
- equipartition
- transport coefficients
- thermodynamic work

MECHANICS ↔ ELECTROMAGNETISM
- Lorentz force
- charged-particle trajectories
- electromagnetic momentum
- radiation reaction where appropriate
- motors and generators

ELECTROMAGNETISM ↔ OPTICS
- Maxwell equations
- electromagnetic waves
- polarization
- dispersion
- reflection/refraction
- waveguides
- interference
- diffraction
- lasers

THERMODYNAMICS ↔ STATISTICAL PHYSICS
- microstates/macrostates
- entropy
- partition functions
- equations of state
- phase transitions
- fluctuations

QUANTUM ↔ ELECTROMAGNETISM
- photons
- atomic transitions
- spontaneous/stimulated emission
- quantum harmonic oscillator
- quantized electromagnetic modes

QUANTUM ↔ CONDENSED MATTER
- bands
- fermions
- phonons
- Fermi surface
- superconductivity
- tunneling

RELATIVITY ↔ ELECTROMAGNETISM
- Lorentz covariance
- relativistic fields
- four-potential
- electromagnetic field tensor

GENERAL RELATIVITY ↔ ASTROPHYSICS
- compact objects
- black holes
- gravitational waves
- cosmology
- relativistic stellar structure

FLUIDS ↔ ASTROPHYSICS
- accretion
- stellar interiors
- hydrodynamic instabilities
- radiation-hydrodynamics where supported

PLASMA ↔ ELECTROMAGNETISM
- charged fluids
- Maxwell equations
- Lorentz force
- MHD
- waves and instabilities

WAVES ↔ QUANTUM
- wave-particle duality
- wave packets
- Fourier analysis
- dispersion

# CONSERVATION-LAW LAYER

Implement a first-class conservation framework supporting, where applicable:
- conservation of mass
- conservation of linear momentum
- conservation of angular momentum
- conservation of energy
- conservation of electric charge
- probability normalization
- entropy inequalities
- charge/current continuity
- relativistic four-momentum
- stress-energy conservation
- particle-number conservation where a model actually preserves it

Each conservation rule must be independently testable.

# DIMENSIONAL ANALYSIS LAYER

Implement:
- SI base dimensions
- derived dimensions
- automatic unit conversion
- dimensional equation checking
- dimensionless-group detection
- Buckingham Pi analysis
- warnings for dimensionally invalid expressions
- unit-aware constants
- unit-aware graph axes
- precision and significant-figure propagation

# SOLVER LAYER

Support a solver-selection graph including:
- algebraic solving
- linear systems
- nonlinear root finding
- ordinary differential equations
- partial differential equations
- constrained dynamics
- stiff ODEs
- Hamiltonian/symplectic integration
- event detection
- collision detection
- contact constraints
- rigid-body integration
- particle-field coupling
- circuit differential equations
- thermal balance equations
- wave propagation
- diffusion
- fluid equations
- eigenvalue problems
- Monte Carlo/statistical sampling

Never choose a solver blindly. Record why a solver was selected.

# SIMULATION OBJECTS

Support a generic object model with:
Particle
RigidBody
SoftBody
FluidVolume
FluidParticle
Field
ElectricField
MagneticField
ElectromagneticWave
Circuit
Resistor
Capacitor
Inductor
Battery
Diode
Transistor
HeatReservoir
ThermalBody
Gas
Material
Crystal
OpticalElement
Lens
Mirror
Grating
Polarizer
Laser
Atom
Molecule
Nucleus
QuantumState
QuantumSystem
Plasma
Star
Planet
BlackHole
SpacetimeRegion
CustomObservable
Sensor
Emitter
Boundary
Constraint

Every object must expose:
state
parameters
material_properties
interactions
constraints
initial_conditions
observables
visualization
supported_laws

# INTERACTION GRAPH

Implement interaction categories:
gravity
contact
friction
drag
spring
constraint
electrostatic
magnetic
Lorentz
radiative
thermal_conduction
convection
radiation
pressure
viscous
elastic
plastic
collision
diffusion
reaction
field_coupling
quantum_coupling
boundary_coupling

Interactions must be composable and must not overwrite one another silently.

# EXPERIMENT GENERATION

For every major law, generate experiment templates with:
- objective
- setup
- controllable parameters
- measured variables
- predicted variables
- initial conditions
- boundary conditions
- procedure
- expected graph
- expected invariants
- uncertainty sources
- failure modes
- interpretation
- extension experiments

# VALIDATION

Automatically create tests for:
- known analytical solutions
- limiting cases
- conservation
- dimensional consistency
- symmetry
- reversibility where applicable
- convergence
- numerical stability
- parameter scaling
- zero-input behavior
- equilibrium behavior
- extreme-but-valid parameters

# SAFETY / NUMERICAL GUARDRAILS

The engine must detect:
- division by zero
- invalid square roots/logarithms
- NaN and infinity propagation
- negative absolute temperature where unsupported
- invalid material parameters
- impossible initial states
- inconsistent units
- superluminal speeds in special-relativistic models
- invalid Lorentz-factor domains
- negative densities where the model forbids them
- nonphysical probabilities
- unstable time steps
- solver divergence
- boundary-condition conflicts
- model-domain violations

# EXPLANATION GRAPH

For every displayed result, provide a machine-readable provenance chain:

input
→ physical object
→ selected model
→ governing law
→ substituted parameters
→ intermediate quantities
→ numerical solver
→ final observable

Allow the UI to open this graph interactively.

# REGISTRY COMPLETENESS REQUIREMENT

Do not stop at the top-level names listed above.

Recursively expand every major node into:
A. definitions
B. governing equations
C. derived equations
D. limiting cases
E. special cases
F. inverse problems
G. conservation relations
H. dimensional relations
I. numerical solvers
J. experiments
K. visualizations
L. dependencies
M. cross-domain links
N. validation tests

Continue recursively until additional expansion would only create duplicate
representations of the same physical relationship.

# IMPLEMENTATION REQUIREMENT FOR R1 SCHOOL

Inspect the existing R1 School Laboratory architecture before modifying it.

Do not replace existing architecture blindly.

Reuse existing:
- schema conventions
- experiment schema
- physics capability registry if present
- API patterns
- validation utilities
- simulation engine
- UI components
- state management
- persistence layer
- test infrastructure

If a registry already exists, migrate it rather than creating a competing registry.

The final implementation should expose a single source of truth for physics capabilities.

# OUTPUT CONTRACT FOR THE CODING AGENT

Return:
1. architecture assessment
2. physics capability registry design
3. schema changes
4. implementation plan
5. files created/modified
6. dependency graph
7. solver registry
8. law registry
9. validation framework
10. test coverage
11. example simulations
12. limitations and intentionally unsupported regimes

Then implement the system.

Do not merely create static text describing physics.
Create executable, structured capability definitions that the R1 Lab can consume.

FINAL PRINCIPLE

R1 Lab is not a collection of isolated calculators.

It is a composable physics world engine in which:
objects + fields + constraints + materials + initial conditions
→ governing laws
→ derived equations
→ numerical solvers
→ observables
→ experiments
→ explanations.

The architecture must make it possible to add a new physical theory/model as a new
capability node without rewriting unrelated simulation code.
