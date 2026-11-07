'use strict';
const fs = require('fs');
const ROOT = "C:\\Users\\youssouf\\Workspace\\01-Work\\Software-Development\\R1-School\\public\\r1sims\\";
const OUT = "C:\\Users\\youssouf\\Workspace\\01-Work\\Software-Development\\R1-School\\graphify-out\\.graphify_chunk_014.json";

const files = [
{stem:"public_r1sims_coupled_pendulums_coupled_pendulums", p:"coupled-pendulums\\coupled-pendulums.html", label:"Coupled Pendulums Simulation",
 stepReadUI:false, drawReadUI:false, hasReset:true, lines:192,
 extras:[["deriv","deriv (Coupled Pendulum Equations of Motion)"],["rk4","rk4 (Runge-Kutta 4 Integrator)"]],
 edges:[["step","rk4"],["rk4","deriv"],["resetsim","readui"]]},

{stem:"public_r1sims_damped_driven_oscillation_damped_driven_oscillation", p:"damped-driven-oscillation\\damped-driven-oscillation.html", label:"Damped and Driven Oscillation Simulation",
 stepReadUI:true, drawReadUI:false, hasReset:true, lines:191,
 extras:[["deriv","deriv (Damped-Driven Oscillator Equation)"],["rk4","rk4 (Runge-Kutta 4 Integrator)"]],
 edges:[["step","rk4"],["rk4","deriv"]]},

{stem:"public_r1sims_dc_motor_dc_motor", p:"dc-motor\\dc-motor.html", label:"DC Motor Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:true, lines:153,
 extras:[], edges:[]},

{stem:"public_r1sims_dipole_field_dipole_field", p:"dipole-field\\dipole-field.html", label:"Electric Dipole Field Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:true, lines:155,
 extras:[["fieldat","fieldAt (Dipole E and V Sampling)"]],
 edges:[["draw","fieldat"]]},

{stem:"public_r1sims_doppler_effect_doppler_effect", p:"doppler-effect\\doppler-effect.html", label:"Doppler Effect Simulation",
 stepReadUI:true, drawReadUI:false, hasReset:true, lines:163,
 extras:[], edges:[]},

{stem:"public_r1sims_double_pendulum_double_pendulum", p:"double-pendulum\\double-pendulum.html", label:"Double Pendulum Chaos Simulation",
 stepReadUI:false, drawReadUI:false, hasReset:true, lines:179,
 extras:[["deriv","deriv (Double Pendulum Equations of Motion)"],["energy","energy (Mechanical Energy)"],["rk4step","rk4step (Runge-Kutta 4 Stepper)"]],
 edges:[["rk4step","deriv"],["step","rk4step"],["draw","energy"],["resetsim","readui"]]},

{stem:"public_r1sims_drift_velocity_drift_velocity", p:"drift-velocity\\drift-velocity.html", label:"Drift Velocity Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:true, lines:134,
 extras:[["vd","vd (Drift Speed I/nqA)"]],
 edges:[["step","vd"],["draw","vd"]]},

{stem:"public_r1sims_em_wave_em_wave", p:"em-wave\\em-wave.html", label:"Electromagnetic Wave Simulation",
 stepReadUI:false, drawReadUI:false, hasReset:false, lines:150,
 extras:[], edges:[]},

{stem:"public_r1sims_equilibrium_equilibrium", p:"equilibrium\\equilibrium.html", label:"Chemical Equilibrium Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:true, lines:144,
 extras:[], edges:[]},

{stem:"public_r1sims_escape_velocity_escape_velocity", p:"escape-velocity\\escape-velocity.html", label:"Escape Velocity Simulation",
 stepReadUI:false, drawReadUI:false, hasReset:true, lines:192,
 extras:[["vesc","vesc (Escape Speed sqrt(2GM/R))"]],
 edges:[["step","vesc"],["resetsim","readui"]]},

{stem:"public_r1sims_exp_log_exp_log", p:"exp-log\\exp-log.html", label:"Exponentials and Logarithms Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:true, lines:136,
 extras:[["f","f (Exponential y = A e^{kx})"]],
 edges:[["draw","f"]]},

{stem:"public_r1sims_galvanic_cell_galvanic_cell", p:"galvanic-cell\\galvanic-cell.html", label:"Galvanic Cell Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:true, lines:164,
 extras:[["ecell","eCell (Standard Cell Potential)"]],
 edges:[["step","ecell"],["draw","ecell"]]},

{stem:"public_r1sims_gauss_law_gauss_law", p:"gauss-law\\gauss-law.html", label:"Gauss's Law Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:true, lines:147,
 extras:[["fieldat","fieldAt (Point Charge Field Sampling)"]],
 edges:[["draw","fieldat"]]},

{stem:"public_r1sims_gears_gears", p:"gears\\gears.html", label:"Gear Train Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:true, lines:144,
 extras:[["drawgear","drawGear (Gear Rendering)"]],
 edges:[["draw","drawgear"]]},

{stem:"public_r1sims_gravitational_lensing_gravitational_lensing", p:"gravitational-lensing\\gravitational-lensing.html", label:"Gravitational Lensing Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:true, lines:144,
 extras:[["images","images (Lens Equation Image Positions)"]],
 edges:[["step","readui"],["draw","images"]]},

{stem:"public_r1sims_half_life_lab_half_life_lab", p:"half-life-lab\\half-life-lab.html", label:"Half-Life Lab Simulation",
 stepReadUI:false, drawReadUI:false, hasReset:true, lines:172,
 extras:[["mulberry32","mulberry32 (Deterministic PRNG)"],["alivecount","aliveCount (Surviving Nuclei)"]],
 edges:[["resetsim","readui"],["resetsim","mulberry32"],["step","alivecount"],["draw","alivecount"]]},

{stem:"public_r1sims_hohmann_transfer_hohmann_transfer", p:"hohmann-transfer\\hohmann-transfer.html", label:"Hohmann Transfer Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:true, lines:147,
 extras:[["atrans","aTrans (Transfer Semi-major Axis)"],["dv1","dv1 (Departure Delta-v)"],["dv2","dv2 (Arrival Delta-v)"],["ttrans","tTrans (Transfer Time)"]],
 edges:[["step","ttrans"],["ttrans","atrans"],["draw","dv1"],["draw","dv2"],["draw","atrans"]]},

{stem:"public_r1sims_hubble_expansion_hubble_expansion", p:"hubble-expansion\\hubble-expansion.html", label:"Hubble-Lemaitre Expansion Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:true, lines:149,
 extras:[["rescale","rescale (Comoving Grid Renormalisation)"]],
 edges:[["step","rescale"]]},

{stem:"public_r1sims_hydraulic_press_hydraulic_press", p:"hydraulic-press\\hydraulic-press.html", label:"Hydraulic Press Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:false, lines:173,
 extras:[["a1","A1 (Small Piston Area)"],["a2","A2 (Large Piston Area)"],["f2","F2 (Output Force)"],["needed","needed (Load Weight)"]],
 edges:[["step","f2"],["step","needed"],["f2","a2"],["f2","a1"],["draw","f2"],["draw","a1"]]},

{stem:"public_r1sims_inclined_plane_inclined_plane", p:"inclined-plane\\inclined-plane.html", label:"Inclined Plane Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:true, lines:210,
 extras:[["slopedir","slopeDir (Ramp Direction Vector)"],["blockpos","blockPos (Block Position on Slope)"]],
 edges:[["draw","blockpos"],["blockpos","slopedir"],["draw","slopedir"]]},

{stem:"public_r1sims_length_contraction_length_contraction", p:"length-contraction\\length-contraction.html", label:"Length Contraction Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:true, lines:128,
 extras:[["gamma","gamma (Lorentz Factor)"]],
 edges:[["step","gamma"],["draw","gamma"]]},

{stem:"public_r1sims_lorentz_force_lorentz_force", p:"lorentz-force\\lorentz-force.html", label:"Lorentz Force Simulation",
 stepReadUI:true, drawReadUI:false, hasReset:false, lines:191,
 extras:[["spawn","spawn (Particle Injection)"],["charge","charge (Particle Charge)"],["mass","mass (Particle Mass)"]],
 edges:[["step","charge"],["step","mass"],["step","spawn"],["draw","charge"],["draw","mass"]]},

{stem:"public_r1sims_malus_law_malus_law", p:"malus-law\\malus-law.html", label:"Malus's Law Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:true, lines:147,
 extras:[["polarizer","polarizer (Polarizer Disc Rendering)"],["wavearrow","waveArrow (Wave Drawing)"]],
 edges:[["draw","polarizer"],["draw","wavearrow"]]},

{stem:"public_r1sims_matrix_transform_matrix_transform", p:"matrix-transform\\matrix-transform.html", label:"2x2 Matrix Transformations Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:false, lines:136,
 extras:[["apply","apply (Matrix-Vector Product)"],["setm","setM (Set Matrix Entries)"]],
 edges:[["draw","apply"]]},

{stem:"public_r1sims_motional_emf_motional_emf", p:"motional-emf\\motional-emf.html", label:"Motional EMF Simulation",
 stepReadUI:true, drawReadUI:true, hasReset:true, lines:149,
 extras:[], edges:[]}
];

const nodes = [];
const edges = [];
const coverage = {};

function nid(stem, suffix){ return stem + "_" + suffix; }
function addNode(stem, path, suffix, label){
  nodes.push({id:nid(stem,suffix), label, file_type:"code", source_file:path,
    source_location:null, source_url:null, captured_at:null, author:null, contributor:null});
}
function addEdge(path, source, target, relation, confidence, score){
  edges.push({source, target, relation:relation||"calls", confidence:confidence||"EXTRACTED",
    confidence_score:(score===undefined?1.0:score), source_file:path, source_location:null, weight:1.0});
}

for (const f of files){
  const path = ROOT + f.p;
  coverage[path] = f.lines;
  addNode(f.stem, path, "sim", f.label);
  addNode(f.stem, path, "readui", "readUI");
  addNode(f.stem, path, "step", "step");
  addNode(f.stem, path, "draw", "draw");
  addNode(f.stem, path, "frame", "frame (requestAnimationFrame loop)");
  if (f.hasReset) addNode(f.stem, path, "resetsim", "resetSim");
  for (const e of f.extras) addNode(f.stem, path, e[0], e[1]);
  if (f.stepReadUI) addEdge(path, nid(f.stem,"step"), nid(f.stem,"readui"));
  if (f.drawReadUI) addEdge(path, nid(f.stem,"draw"), nid(f.stem,"readui"));
  addEdge(path, nid(f.stem,"frame"), nid(f.stem,"step"));
  addEdge(path, nid(f.stem,"frame"), nid(f.stem,"draw"));
  for (const e of f.edges) addEdge(path, nid(f.stem,e[0]), nid(f.stem,e[1]));
}

// cross-file conceptual relationships
const P = {};
for (const f of files) P[f.stem] = ROOT + f.p;
const S = (stem)=>nid(stem,"sim");

addEdge(P["public_r1sims_coupled_pendulums_coupled_pendulums"], S("public_r1sims_coupled_pendulums_coupled_pendulums"), S("public_r1sims_double_pendulum_double_pendulum"), "conceptually_related_to","INFERRED",0.85);
addEdge(P["public_r1sims_coupled_pendulums_coupled_pendulums"], S("public_r1sims_coupled_pendulums_coupled_pendulums"), S("public_r1sims_damped_driven_oscillation_damped_driven_oscillation"), "conceptually_related_to","INFERRED",0.85);
addEdge(P["public_r1sims_damped_driven_oscillation_damped_driven_oscillation"], S("public_r1sims_damped_driven_oscillation_damped_driven_oscillation"), S("public_r1sims_double_pendulum_double_pendulum"), "conceptually_related_to","INFERRED",0.75);
addEdge(P["public_r1sims_doppler_effect_doppler_effect"], S("public_r1sims_doppler_effect_doppler_effect"), S("public_r1sims_em_wave_em_wave"), "conceptually_related_to","INFERRED",0.65);
addEdge(P["public_r1sims_gauss_law_gauss_law"], S("public_r1sims_gauss_law_gauss_law"), S("public_r1sims_dipole_field_dipole_field"), "conceptually_related_to","INFERRED",0.85);
addEdge(P["public_r1sims_lorentz_force_lorentz_force"], S("public_r1sims_lorentz_force_lorentz_force"), S("public_r1sims_motional_emf_motional_emf"), "conceptually_related_to","INFERRED",0.85);
addEdge(P["public_r1sims_lorentz_force_lorentz_force"], S("public_r1sims_lorentz_force_lorentz_force"), S("public_r1sims_dc_motor_dc_motor"), "conceptually_related_to","INFERRED",0.75);
addEdge(P["public_r1sims_dc_motor_dc_motor"], S("public_r1sims_dc_motor_dc_motor"), S("public_r1sims_motional_emf_motional_emf"), "conceptually_related_to","INFERRED",0.75);
addEdge(P["public_r1sims_galvanic_cell_galvanic_cell"], S("public_r1sims_galvanic_cell_galvanic_cell"), S("public_r1sims_drift_velocity_drift_velocity"), "conceptually_related_to","INFERRED",0.75);
addEdge(P["public_r1sims_escape_velocity_escape_velocity"], S("public_r1sims_escape_velocity_escape_velocity"), S("public_r1sims_hohmann_transfer_hohmann_transfer"), "conceptually_related_to","INFERRED",0.85);
addEdge(P["public_r1sims_gravitational_lensing_gravitational_lensing"], S("public_r1sims_gravitational_lensing_gravitational_lensing"), S("public_r1sims_escape_velocity_escape_velocity"), "conceptually_related_to","INFERRED",0.75);
addEdge(P["public_r1sims_hubble_expansion_hubble_expansion"], S("public_r1sims_hubble_expansion_hubble_expansion"), S("public_r1sims_gravitational_lensing_gravitational_lensing"), "conceptually_related_to","INFERRED",0.65);
addEdge(P["public_r1sims_malus_law_malus_law"], S("public_r1sims_malus_law_malus_law"), S("public_r1sims_em_wave_em_wave"), "conceptually_related_to","INFERRED",0.85);
addEdge(P["public_r1sims_exp_log_exp_log"], S("public_r1sims_exp_log_exp_log"), S("public_r1sims_half_life_lab_half_life_lab"), "conceptually_related_to","INFERRED",0.85);
addEdge(P["public_r1sims_equilibrium_equilibrium"], S("public_r1sims_equilibrium_equilibrium"), S("public_r1sims_half_life_lab_half_life_lab"), "conceptually_related_to","INFERRED",0.65);
addEdge(P["public_r1sims_coupled_pendulums_coupled_pendulums"], nid("public_r1sims_coupled_pendulums_coupled_pendulums","rk4"), nid("public_r1sims_damped_driven_oscillation_damped_driven_oscillation","rk4"), "semantically_similar_to","INFERRED",0.95);
addEdge(P["public_r1sims_coupled_pendulums_coupled_pendulums"], nid("public_r1sims_coupled_pendulums_coupled_pendulums","rk4"), nid("public_r1sims_double_pendulum_double_pendulum","rk4step"), "semantically_similar_to","INFERRED",0.85);
addEdge(P["public_r1sims_damped_driven_oscillation_damped_driven_oscillation"], nid("public_r1sims_damped_driven_oscillation_damped_driven_oscillation","rk4"), nid("public_r1sims_double_pendulum_double_pendulum","rk4step"), "semantically_similar_to","INFERRED",0.85);

const hyperedges = [
 {id:"classical_oscillator_simulations", label:"Classical Oscillator Simulations", relation:"form", confidence:"INFERRED", confidence_score:0.85,
  source_file: P["public_r1sims_coupled_pendulums_coupled_pendulums"],
  nodes:[S("public_r1sims_coupled_pendulums_coupled_pendulums"), S("public_r1sims_damped_driven_oscillation_damped_driven_oscillation"), S("public_r1sims_double_pendulum_double_pendulum")]},
 {id:"electromagnetism_simulations", label:"Electromagnetism Simulations", relation:"participate_in", confidence:"INFERRED", confidence_score:0.75,
  source_file: P["public_r1sims_lorentz_force_lorentz_force"],
  nodes:[S("public_r1sims_lorentz_force_lorentz_force"), S("public_r1sims_motional_emf_motional_emf"), S("public_r1sims_dc_motor_dc_motor"), S("public_r1sims_drift_velocity_drift_velocity"), S("public_r1sims_galvanic_cell_galvanic_cell")]},
 {id:"gravitation_and_cosmology_simulations", label:"Gravitation and Cosmology Simulations", relation:"form", confidence:"INFERRED", confidence_score:0.75,
  source_file: P["public_r1sims_escape_velocity_escape_velocity"],
  nodes:[S("public_r1sims_escape_velocity_escape_velocity"), S("public_r1sims_hohmann_transfer_hohmann_transfer"), S("public_r1sims_gravitational_lensing_gravitational_lensing"), S("public_r1sims_hubble_expansion_hubble_expansion")]}
];

const out = {nodes, edges, hyperedges, input_tokens:0, output_tokens:0, coverage};
fs.writeFileSync(OUT, JSON.stringify(out), 'utf8');
console.log("nodes="+nodes.length+" edges="+edges.length+" hyperedges="+hyperedges.length+" coverage="+Object.keys(coverage).length);
