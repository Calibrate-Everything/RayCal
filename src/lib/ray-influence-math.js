/*
 * Created on Mon Aug 31 2026 03:18:00
 * Author: Mukai (Tom Notch) Yu
 * Email: mukaiy@andrew.cmu.edu
 * Affiliation: Carnegie Mellon University, Robotics Institute
 *
 * Copyright Ⓒ 2026 Mukai (Tom Notch) Yu
 *
 * Interactive, dependency-free ray-representation rigidity study.
 */
// Port of demo/ray_representation_rigidity.js, SHA-256 9fb334bb58e289618a755016e9f6d57afff58b165699ed6c19088d4de75a4bee.
const DEG = Math.PI / 180;

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function norm(values) {
  let total = 0;
  for (let index = 0; index < values.length; index += 1) {
    total += values[index] * values[index];
  }
  return Math.sqrt(total);
}

function normalized(values) {
  const length = Math.max(norm(values), 1e-15);
  return values.map(function (value) {
    return value / length;
  });
}

function makeGrid(rows, columns) {
  const points = [];
  for (let row = 0; row < rows; row += 1) {
    const y = -1 + (2 * row) / (rows - 1);
    for (let column = 0; column < columns; column += 1) {
      const x = -1 + (2 * column) / (columns - 1);
      points.push([x, y]);
    }
  }
  return points;
}

function referenceRay(uv, fieldOfViewDegrees) {
  const radius = Math.hypot(uv[0], uv[1]);
  if (radius < 1e-15) {
    return [1, 0, 0];
  }
  const angle = (radius / Math.sqrt(2)) * ((fieldOfViewDegrees * DEG) / 2);
  return normalized([
    Math.cos(angle),
    -Math.sin(angle) * (uv[0] / radius),
    -Math.sin(angle) * (uv[1] / radius),
  ]);
}

function tangentFrame(ray) {
  let helperIndex = 0;
  if (Math.abs(ray[1]) < Math.abs(ray[helperIndex])) {
    helperIndex = 1;
  }
  if (Math.abs(ray[2]) < Math.abs(ray[helperIndex])) {
    helperIndex = 2;
  }
  const helper = [0, 0, 0];
  helper[helperIndex] = 1;
  const first = normalized(cross(helper, ray));
  const second = normalized(cross(ray, first));
  return [first, second];
}

function normalizedRayUpdate(ray, tangentCoordinates) {
  const frame = tangentFrame(ray);
  return normalized([
    ray[0] +
      frame[0][0] * tangentCoordinates[0] +
      frame[1][0] * tangentCoordinates[1],
    ray[1] +
      frame[0][1] * tangentCoordinates[0] +
      frame[1][1] * tangentCoordinates[1],
    ray[2] +
      frame[0][2] * tangentCoordinates[0] +
      frame[1][2] * tangentCoordinates[1],
  ]);
}

function angularDistanceDegrees(first, second) {
  // atan2 stays accurate when the angle is almost zero (a drag can cross the origin).
  return Math.atan2(norm(cross(first, second)), dot(first, second)) / DEG;
}

function bilinearBasis(points, rows, columns) {
  return points.map(function (uv) {
    const x = ((clamp(uv[0], -1, 1) + 1) * (columns - 1)) / 2;
    const y = ((clamp(uv[1], -1, 1) + 1) * (rows - 1)) / 2;
    const x0 = clamp(Math.floor(x), 0, columns - 1);
    const y0 = clamp(Math.floor(y), 0, rows - 1);
    const x1 = Math.min(x0 + 1, columns - 1);
    const y1 = Math.min(y0 + 1, rows - 1);
    const tx = x - x0;
    const ty = y - y0;
    const result = new Float64Array(rows * columns);
    const indices = [
      y0 * columns + x0,
      y0 * columns + x1,
      y1 * columns + x0,
      y1 * columns + x1,
    ];
    const weights = [
      (1 - tx) * (1 - ty),
      tx * (1 - ty),
      (1 - tx) * ty,
      tx * ty,
    ];
    for (let index = 0; index < indices.length; index += 1) {
      result[indices[index]] += weights[index];
    }
    return result;
  });
}

function cubicAxis(value, count) {
  const coordinate = ((clamp(value, -1, 1) + 1) * (count - 1)) / 2;
  const center = Math.floor(coordinate);
  const fraction = coordinate - center;
  const square = fraction * fraction;
  const cube = square * fraction;
  return {
    indices: [-1, 0, 1, 2].map(function (offset) {
      return clamp(center + offset, 0, count - 1);
    }),
    weights: [
      Math.pow(1 - fraction, 3) / 6,
      (3 * cube - 6 * square + 4) / 6,
      (-3 * cube + 3 * square + 3 * fraction + 1) / 6,
      cube / 6,
    ],
  };
}

function cubicBSplineBasis(points, rows, columns) {
  return points.map(function (uv) {
    const x = cubicAxis(uv[0], columns);
    const y = cubicAxis(uv[1], rows);
    const result = new Float64Array(rows * columns);
    for (let yi = 0; yi < 4; yi += 1) {
      for (let xi = 0; xi < 4; xi += 1) {
        const index = y.indices[yi] * columns + x.indices[xi];
        result[index] += y.weights[yi] * x.weights[xi];
      }
    }
    return result;
  });
}

function polynomialBasis(points, degree) {
  const powers = [];
  for (let total = 0; total <= degree; total += 1) {
    for (let xDegree = 0; xDegree <= total; xDegree += 1) {
      powers.push([xDegree, total - xDegree]);
    }
  }
  return points.map(function (uv) {
    return Float64Array.from(
      powers.map(function (power) {
        return Math.pow(uv[0], power[0]) * Math.pow(uv[1], power[1]);
      }),
    );
  });
}

function factorial(value) {
  let result = 1;
  for (let index = 2; index <= value; index += 1) {
    result *= index;
  }
  return result;
}

function realSphericalHarmonicBasis(points, maxDegree, fieldOfViewDegrees) {
  return points.map(function (uv) {
    const ray = referenceRay(uv, fieldOfViewDegrees);
    const cosineTheta = clamp(ray[2], -1, 1);
    const phi = Math.atan2(ray[1], ray[0]);
    const sineTheta = Math.sqrt(Math.max(0, 1 - cosineTheta * cosineTheta));
    const associated = {};
    associated["0,0"] = 1;
    for (let order = 1; order <= maxDegree; order += 1) {
      associated[order + "," + order] =
        -(2 * order - 1) *
        sineTheta *
        associated[order - 1 + "," + (order - 1)];
    }
    for (let order = 0; order <= maxDegree; order += 1) {
      if (order < maxDegree) {
        associated[order + 1 + "," + order] =
          (2 * order + 1) * cosineTheta * associated[order + "," + order];
      }
      for (let degree = order + 2; degree <= maxDegree; degree += 1) {
        associated[degree + "," + order] =
          ((2 * degree - 1) *
            cosineTheta *
            associated[degree - 1 + "," + order] -
            (degree + order - 1) * associated[degree - 2 + "," + order]) /
          (degree - order);
      }
    }
    const values = [];
    for (let degree = 0; degree <= maxDegree; degree += 1) {
      for (let order = -degree; order <= degree; order += 1) {
        const magnitude = Math.abs(order);
        const normalization = Math.sqrt(
          ((2 * degree + 1) / (4 * Math.PI)) *
            (factorial(degree - magnitude) / factorial(degree + magnitude)),
        );
        let value = normalization * associated[degree + "," + magnitude];
        if (order < 0) {
          value *= Math.sqrt(2) * Math.sin(magnitude * phi);
        } else if (order > 0) {
          value *= Math.sqrt(2) * Math.cos(magnitude * phi);
        }
        values.push(value);
      }
    }
    return Float64Array.from(values);
  });
}

function radialParametricJacobian(points) {
  return points.map(function (uv) {
    const x = uv[0];
    const y = uv[1];
    const radiusSquared = x * x + y * y;
    return [
      Float64Array.from([
        x,
        1,
        0,
        x * radiusSquared,
        x * radiusSquared * radiusSquared,
        2 * x * y,
        radiusSquared + 2 * x * x,
      ]),
      Float64Array.from([
        y,
        0,
        1,
        y * radiusSquared,
        y * radiusSquared * radiusSquared,
        radiusSquared + 2 * y * y,
        2 * x * y,
      ]),
    ];
  });
}

function separableJacobian(basis) {
  const rank = basis[0].length;
  return basis.map(function (row) {
    const first = new Float64Array(2 * rank);
    const second = new Float64Array(2 * rank);
    for (let index = 0; index < rank; index += 1) {
      first[2 * index] = row[index];
      second[2 * index + 1] = row[index];
    }
    return [first, second];
  });
}

function identityJacobian(rayCount) {
  const parameterCount = 2 * rayCount;
  const result = [];
  for (let ray = 0; ray < rayCount; ray += 1) {
    const first = new Float64Array(parameterCount);
    const second = new Float64Array(parameterCount);
    first[2 * ray] = 1;
    second[2 * ray + 1] = 1;
    result.push([first, second]);
  }
  return result;
}

function concatenateJacobians(first, second) {
  return first.map(function (rows, ray) {
    return [
      Float64Array.from(
        Array.from(rows[0]).concat(Array.from(second[ray][0])),
      ),
      Float64Array.from(
        Array.from(rows[1]).concat(Array.from(second[ray][1])),
      ),
    ];
  });
}

function makeModel(key, label, family, jacobian, weights, assumption) {
  return {
    key: key,
    label: label,
    family: family,
    jacobian: jacobian,
    weights: Float64Array.from(weights),
    parameterCount: weights.length,
    assumption: assumption,
  };
}

function buildModels(points, fieldOfViewDegrees) {
  const parametric = radialParametricJacobian(points);
  const polynomial = separableJacobian(polynomialBasis(points, 7));
  const sphericalHarmonic = separableJacobian(
    realSphericalHarmonicBasis(points, 5, fieldOfViewDegrees),
  );
  const bspline = separableJacobian(cubicBSplineBasis(points, 6, 6));
  const fineBSpline = separableJacobian(cubicBSplineBasis(points, 12, 12));
  const controls = separableJacobian(bilinearBasis(points, 6, 6));
  const hybrid = concatenateJacobians(parametric, bspline);
  return {
    individual_ray_identity: makeModel(
      "individual_ray_identity",
      "Independent / individual ray",
      "independent",
      identityJacobian(points.length),
      new Array(2 * points.length).fill(1),
      "Each sample has its own two tangent coefficients. Moving one leaves every other sample unchanged.",
    ),
    independent_controls_6x6: makeModel(
      "independent_controls_6x6",
      "Independent controls (6×6, bilinear query)",
      "independent controls",
      controls,
      new Array(72).fill(1),
      "Bilinear interpolation mixes nearby controls, so neighboring samples share some of the same coefficients.",
    ),
    cubic_bspline_6x6: makeModel(
      "cubic_bspline_6x6",
      "Local cubic B-spline (6×6)",
      "B-spline",
      bspline,
      new Array(72).fill(1),
      "Each sample blends at most 4 × 4 cubic B-spline controls. Samples that share controls can move together.",
    ),
    cubic_bspline_12x12: makeModel(
      "cubic_bspline_12x12",
      "Local cubic B-spline (12×12 diagnostic)",
      "B-spline",
      fineBSpline,
      new Array(288).fill(1),
      "Finer knots give the same 4 × 4 support a smaller footprint. This grid uses four times as many parameters as the 6 × 6 spline.",
    ),
    polynomial_d7: makeModel(
      "polynomial_d7",
      "Image polynomial (degree 7)",
      "polynomial",
      polynomial,
      new Array(72).fill(1),
      "Monomials through total degree seven span the image. Each polynomial coefficient has the same weight in the update.",
    ),
    spherical_harmonic_l5: makeModel(
      "spherical_harmonic_l5",
      "Real spherical harmonic (ℓ ≤ 5)",
      "spherical harmonic",
      sphericalHarmonic,
      new Array(72).fill(1),
      "The basis is evaluated on the reference sphere. Each real spherical harmonic has a separate coefficient for each local tangent axis.",
    ),
    radial_parametric_proxy: makeModel(
      "radial_parametric_proxy",
      "Parametric reference proxy (7)",
      "parametric/reference",
      parametric,
      new Array(7).fill(1),
      "The seven shared coefficients describe scale, two principal shifts, two radial terms, and two decentering terms. This is a local proxy, not a full camera model.",
    ),
    hybrid_parametric_bspline: makeModel(
      "hybrid_parametric_bspline",
      "Hybrid reference + B-spline residual",
      "hybrid/reference+residual",
      hybrid,
      new Array(7).fill(1).concat(new Array(72).fill(10)),
      "The radial proxy is combined with a 6 × 6 spline residual. Each squared residual coefficient gets ten times the weight of a squared proxy coefficient.",
    ),
  };
}

function solveTwoByTwo(matrix, right) {
  const determinant =
    matrix[0][0] * matrix[1][1] - matrix[0][1] * matrix[1][0];
  if (Math.abs(determinant) < 1e-24) {
    throw new Error("selected-ray Jacobian is rank deficient");
  }
  return [
    (matrix[1][1] * right[0] - matrix[0][1] * right[1]) / determinant,
    (-matrix[1][0] * right[0] + matrix[0][0] * right[1]) / determinant,
  ];
}

function minimumWeightedResponse(model, selectedIndex, desired) {
  const selected = model.jacobian[selectedIndex];
  const parameterCount = model.parameterCount;
  const weightedTranspose = [
    new Float64Array(parameterCount),
    new Float64Array(parameterCount),
  ];
  for (let parameter = 0; parameter < parameterCount; parameter += 1) {
    weightedTranspose[0][parameter] =
      selected[0][parameter] / model.weights[parameter];
    weightedTranspose[1][parameter] =
      selected[1][parameter] / model.weights[parameter];
  }
  const gram = [
    [1e-12, 0],
    [0, 1e-12],
  ];
  for (let axis = 0; axis < 2; axis += 1) {
    for (let other = 0; other < 2; other += 1) {
      for (let parameter = 0; parameter < parameterCount; parameter += 1) {
        gram[axis][other] +=
          selected[axis][parameter] * weightedTranspose[other][parameter];
      }
    }
  }
  const multiplier = solveTwoByTwo(gram, desired);
  const parameterDelta = new Float64Array(parameterCount);
  for (let parameter = 0; parameter < parameterCount; parameter += 1) {
    parameterDelta[parameter] =
      weightedTranspose[0][parameter] * multiplier[0] +
      weightedTranspose[1][parameter] * multiplier[1];
  }
  const response = model.jacobian.map(function (rows) {
    const value = [0, 0];
    for (let parameter = 0; parameter < parameterCount; parameter += 1) {
      value[0] += rows[0][parameter] * parameterDelta[parameter];
      value[1] += rows[1][parameter] * parameterDelta[parameter];
    }
    return value;
  });
  return {
    parameterDelta: parameterDelta,
    response: response,
  };
}

function responseMetrics(
  model,
  points,
  selectedIndex,
  desired,
  fieldOfViewDegrees,
) {
  const solved = minimumWeightedResponse(model, selectedIndex, desired);
  const motions = solved.response.map(function (offset, index) {
    if (offset[0] === 0 && offset[1] === 0) return 0;
    const ray = referenceRay(points[index], fieldOfViewDegrees);
    return angularDistanceDegrees(ray, normalizedRayUpdate(ray, offset));
  });
  const selectedMotion = Math.max(motions[selectedIndex], 1e-15);
  const affected = motions.map(function (motion) {
    return motion > selectedMotion * 1e-3;
  });
  const collateral = motions.filter(function (_motion, index) {
    return index !== selectedIndex;
  });
  let supportRadius = 0;
  for (let index = 0; index < points.length; index += 1) {
    if (affected[index]) {
      supportRadius = Math.max(
        supportRadius,
        Math.hypot(
          points[index][0] - points[selectedIndex][0],
          points[index][1] - points[selectedIndex][1],
        ),
      );
    }
  }
  return {
    response: solved.response,
    parameterDelta: solved.parameterDelta,
    motionsDegrees: motions,
    affectedRayFraction:
      affected.filter(function (value) {
        return value;
      }).length / points.length,
    meanCollateralDegrees:
      collateral.reduce(function (sum, value) {
        return sum + value;
      }, 0) / collateral.length,
    maxCollateralDegrees: Math.max.apply(null, collateral),
    supportRadiusNormalized: supportRadius,
    selectedMotionDegrees: motions[selectedIndex],
  };
}

export { DEG, buildModels, makeGrid, minimumWeightedResponse, normalizedRayUpdate, referenceRay, responseMetrics };
