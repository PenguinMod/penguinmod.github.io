export default async function ({ addon, console }) {
  var BlocklyInstance = await addon.tab.traps.getBlockly();

  (function (Blockly) {
    const BlockSvg = BlocklyInstance.BlockSvg;
    var vm = addon.tab.traps.vm;

    const ogFieldImageInit = BlocklyInstance.FieldImage.prototype.init;
    const ogRender = BlockSvg.prototype.render;

    const { GRID_UNIT } = BlockSvg;
    const cached_scalers = {};

    // gets the superellipse strength setting
    function getSuperellipseHandleFactor() {
      const setting = addon.settings.get("superellipseFactor") || 100;
      // normalize the setting to values we can use
      return 0.55 + ((setting - 50) / 100) * 0.30;
    }

    // arc to superellipse
    function convertRoundPathToSuperellipse(pathString) {
      // path parsing stuff (thanks stackoverflow)
      const commands = pathString.match(/[mMhHvVlLcCaAzZ][^mMhHvVlLcCaAzZ]*/g);
      if (!commands) return pathString;
      
      let currentX = 0;
      let currentY = 0;
      let newCommands = [];
      
      for (let cmd of commands) {
        const type = cmd[0];
        const args = cmd.slice(1).trim().split(/[\s,]+/).filter(s => s).map(parseFloat);
        
        if (type === 'm' || type === 'M') {
          if (type === 'm') {
            currentX += args[0] || 0;
            currentY += args[1] || 0;
          } else {
            currentX = args[0] || 0;
            currentY = args[1] || 0;
          }
          newCommands.push(cmd);
        } else if (type === 'H') {
          currentX = args[0];
          newCommands.push(cmd);
        } else if (type === 'h') {
          currentX += args[0];
          newCommands.push(cmd);
        } else if (type === 'V') {
          currentY = args[0];
          newCommands.push(cmd);
        } else if (type === 'v') {
          currentY += args[0];
          newCommands.push(cmd);
        } else if (type === 'a' || type === 'A') {
          const rx = args[0];
          const ry = args[1];
          const dx = args[5];
          const dy = args[6];
          
          const r = rx;
          const handle = r * getSuperellipseHandleFactor();
          
          if (dx === 0 && dy > 0) {
            const topCurve = `C ${currentX + handle} ${currentY}, ${currentX + r} ${currentY + (r - handle)}, ${currentX + r} ${currentY + r}`;
            const bottomCurve = `C ${currentX + r} ${currentY + r + handle}, ${currentX + handle} ${currentY + 2 * r}, ${currentX} ${currentY + 2 * r}`;
            
            newCommands.push(topCurve);
            newCommands.push(bottomCurve);
            
            currentY += 2 * r;
          } else if (dx === 0 && dy < 0) {
            const bottomCurve = `C ${currentX - handle} ${currentY}, ${currentX - r} ${currentY - (r - handle)}, ${currentX - r} ${currentY - r}`;
            const topCurve = `C ${currentX - r} ${currentY - r - handle}, ${currentX - handle} ${currentY - 2 * r}, ${currentX} ${currentY - 2 * r}`;
            
            newCommands.push(bottomCurve);
            newCommands.push(topCurve);
            
            currentY -= 2 * r;
          } else {
            newCommands.push(cmd);
          }
        } else {
          newCommands.push(cmd);
        }
      }
      
      return newCommands.join(' ');
    }

    BlockSvg.prototype.render = function(opt_bubble) {
      const result = ogRender.call(this, opt_bubble);
      
      if (addon.settings.get("superellipseReporters")) {
        if (this.outputConnection && !this.previousConnection && !this.nextConnection) {
          const pathElement = this.svgPath_;
          if (pathElement) {
            const currentPath = pathElement.getAttribute('d');
            // if it contains an "a" arc command
            if (currentPath && currentPath.includes('a ')) {
              const radiusMatch = currentPath.match(/a\s+([\d.]+)/);
              const radius = radiusMatch ? parseFloat(radiusMatch[1]) : 20;
              
              const newPath = convertRoundPathToSuperellipse(currentPath);
              pathElement.setAttribute('d', newPath);
            }
          }
        }
      }
      
      return result;
    };

    function path2SegmentList(path) {
      const cmds = structuredClone(BlockSvg.CUSTOM_NOTCH_UTIL.supportedCommands);
      cmds.z = 0;
      const segment = /([astvzqmhlc])([^astvzqmhlc]*)/ig;
    	const data = [];
    	path.replace(segment, (_, command, args) => {
    		let type = command.toLowerCase();
    		const numbers = args.match(/-?[0-9]*\.?[0-9]+(?:e[-+]?\d+)?/ig);
    		args = numbers ? numbers.map(Number) : [];
		    if (type == "m" && args.length > 2) {
		    	data.push([command].concat(args.splice(0, 2)));
		    	type = "l";
		    	command = command == "m" ? "l" : "L";
		    }

        while (true) {
          if (args.length == cmds[type]) {
            args.unshift(command);
            return data.push(args);
          }
          if (args.length < cmds[type]) throw new Error("malformed path data");
          data.push([command].concat(args.splice(0, cmds[type])));
        }
      });
      return data;
    }

    function scalePathXY (path, scaleX, scaleY) {
      const segments = path2SegmentList(path);
      return segments.map((segment) => {
        const name = segment[0].toLowerCase();
        if (name === "v") {
          segment[1] *= scaleY;
          return segment;
        }
        if (name === "a") {
          segment[1] *= scaleX;
          segment[2] *= scaleY;
          segment[6] *= scaleX;
          segment[7] *= scaleY;
          return segment;
        }

        return segment.map((val, i) => {
          if (!i) return val;
          return val *= i % 2 ? scaleX : scaleY;
        });
      }).flat().join(" ");
    }

    // reporters use arcs, but superellipses are cooler and need cool bezier curves
    function arcToSuperellipseBezier(rx, ry, multiplier) {
      const handle = SUPERELLIPSE_MAGIC * SUPERELLIPSE_FACTOR;
      const cx1 = rx * handle;
      const cy1 = 0;
      const cx2 = rx;
      const cy2 = ry * (1 - handle);
      const x = rx;
      const y = ry;
      
      return `c ${cx1} ${cy1} ${cx2} ${cy2} ${x} ${y}`;
    }

    function updateAllBlocks() {
      const workspace = Blockly.getMainWorkspace();
      if (workspace) {
        if (vm.editingTarget) {
          vm.emitWorkspaceUpdate();
        }
        const flyout = workspace.getFlyout();
        if (flyout) {
          const flyoutWorkspace = flyout.getWorkspace();
          Blockly.Xml.clearWorkspaceAndLoadFromXml(Blockly.Xml.workspaceToDom(flyoutWorkspace), flyoutWorkspace);
          workspace.getToolbox().refreshSelection();
          workspace.toolboxRefreshEnabled_ = true;
        }
      }
    }

    function applyChanges(
      paddingSize = addon.settings.get("paddingSize"),
      cornerSize = addon.settings.get("cornerSize"),
      notchSize = addon.settings.get("notchSize"),
      iconSize = addon.settings.get("iconSize")
    ) {
      let multiplier = paddingSize / 100;
      cached_scalers.multiplier = multiplier;
      cached_scalers.notchSize = notchSize;
      cornerSize = cornerSize / 100;
      notchSize = notchSize / 100;
      iconSize = iconSize / 100;

      BlockSvg.SEP_SPACE_Y = 2 * GRID_UNIT * multiplier;
      BlockSvg.MIN_BLOCK_X = 16 * GRID_UNIT * multiplier;
      BlockSvg.MIN_BLOCK_X_OUTPUT = 12 * GRID_UNIT * multiplier;
      BlockSvg.MIN_BLOCK_X_SHADOW_OUTPUT = 10 * GRID_UNIT * multiplier;
      BlockSvg.MIN_BLOCK_Y = 12 * GRID_UNIT * multiplier;
      BlockSvg.EXTRA_STATEMENT_ROW_Y = 8 * GRID_UNIT * multiplier;
      BlockSvg.MIN_BLOCK_X_WITH_STATEMENT = 40 * GRID_UNIT * multiplier;
      BlockSvg.MIN_BLOCK_Y_SINGLE_FIELD_OUTPUT = 8 * GRID_UNIT * multiplier;
      BlockSvg.MIN_BLOCK_Y_REPORTER = 10 * GRID_UNIT * multiplier;
      BlockSvg.MIN_STATEMENT_INPUT_HEIGHT = 6 * GRID_UNIT * multiplier;
      BlockSvg.NOTCH_WIDTH = 8 * GRID_UNIT * multiplier;
      BlockSvg.NOTCH_HEIGHT = 2 * GRID_UNIT * multiplier * notchSize;
      BlockSvg.NOTCH_START_PADDING = 3 * GRID_UNIT; //* multiplier
      BlockSvg.ICON_SEPARATOR_HEIGHT = 10 * GRID_UNIT * multiplier * iconSize;

      BlockSvg.NOTCH_PATH_LEFT =
        `c 2 0 3 ${1 * notchSize} 4 ${2 * notchSize} ` +
        `l ${4 * multiplier * notchSize} ${4 * multiplier * notchSize} ` +
        `c 1 ${1 * notchSize} 2 ${2 * notchSize} 4 ${2 * notchSize} ` +
        `h ${24 * (multiplier - 0.5)} ` +
        `c 2 0 3 ${-1 * notchSize} 4 ${-2 * notchSize} ` +
        `l ${4 * multiplier * notchSize} ${-4 * multiplier * notchSize} ` +
        `c 1 ${-1 * notchSize} 2 ${-2 * notchSize} 4 ${-2 * notchSize} `
      BlockSvg.NOTCH_PATH_RIGHT =
        `h ${(-4 * (cornerSize - 1) - 5 * (1 - notchSize))} ` +
        `c -2 0 -3 ${1 * notchSize} -4 ${2 * notchSize} ` +
        `l ${-4 * multiplier * notchSize} ${4 * multiplier * notchSize} ` +
        `c -1 ${1 * notchSize} -2 ${2 * notchSize} -4 ${2 * notchSize} ` +
        `h ${-24 * (multiplier - 0.5)} ` +
        `c -2 0 -3 ${-1 * notchSize} -4 ${-2 * notchSize} ` +
        `l ${-4 * multiplier * notchSize} ${-4 * multiplier * notchSize} ` +
        `c -1 ${-1 * notchSize} -2 ${-2 * notchSize} -4 ${-2 * notchSize} `

      /* Custom Notch API Support */
      const adjustedNotchSize = (multiplier > 1 ? multiplier - 0.05 :
          multiplier < 1 ? multiplier + 0.05 : multiplier) + ((cornerSize - 1) / 10);
      cached_scalers.adjustedNotchSize = adjustedNotchSize;
      BlockSvg.CUSTOM_NOTCHES.forEach((notch) => {
        if (!notch.ogLeft) {
          notch.ogLeft = notch.left;
          notch.ogRight = notch.right;
        }
        notch.left = scalePathXY(notch.ogLeft, adjustedNotchSize, notchSize);
        notch.right = scalePathXY(notch.ogRight, adjustedNotchSize, notchSize);
      });

      /* Custom Shape API Support */
      BlockSvg.CUSTOM_SHAPES.forEach((shape) => {
        if (!shape.ogEmptySize) {
          shape.ogEmptySize = shape.emptyInputWidth;
          shape.ogEmptyPath = shape.emptyInputPath;
        }
        shape.emptyInputWidth = shape.ogEmptySize * multiplier;
        shape.emptyInputPath = scalePathXY(shape.ogEmptyPath, multiplier, multiplier);
        if (shape.emptyInputPath[0] !== "M" && shape.emptyInputPath[0] !== "m") {
            shape.emptyInputPath = "M" + shape.emptyInputPath;
        }
      });

      BlockSvg.INPUT_SHAPE_HEXAGONAL_WIDTH = 12 * GRID_UNIT * multiplier;
      BlockSvg.INPUT_SHAPE_HEXAGONAL =
        "M " +
        4 * GRID_UNIT * multiplier +
        ",0 " +
        " h " +
        4 * GRID_UNIT +
        " l " +
        4 * GRID_UNIT * multiplier +
        "," +
        4 * GRID_UNIT * multiplier +
        " l " +
        -4 * GRID_UNIT * multiplier +
        "," +
        4 * GRID_UNIT * multiplier +
        " h " +
        -4 * GRID_UNIT +
        " l " +
        -4 * GRID_UNIT * multiplier +
        "," +
        -4 * GRID_UNIT * multiplier +
        " l " +
        4 * GRID_UNIT * multiplier +
        "," +
        -4 * GRID_UNIT * multiplier +
        " z";

      BlockSvg.INPUT_SHAPE_ROUND_WIDTH = 12 * GRID_UNIT * multiplier;
      BlockSvg.INPUT_SHAPE_ROUND =
        "M " +
        4 * GRID_UNIT * multiplier +
        ",0" +
        " h " +
        4 * GRID_UNIT * multiplier +
        " a " +
        4 * GRID_UNIT * multiplier +
        " " +
        4 * GRID_UNIT * multiplier +
        " 0 0 1 0 " +
        8 * GRID_UNIT * multiplier +
        " h " +
        -4 * GRID_UNIT * multiplier +
        " a " +
        4 * GRID_UNIT * multiplier +
        " " +
        4 * GRID_UNIT * multiplier +
        " 0 0 1 0 -" +
        8 * GRID_UNIT * multiplier +
        " z";

      BlockSvg.INPUT_SHAPE_SQUARE_WIDTH = 12 * GRID_UNIT * multiplier;
      BlockSvg.INPUT_SHAPE_SQUARE =
        'm 0,4A 4,4 0 0,1 4,0'+
        ' h ' + (12 * GRID_UNIT * multiplier - 2 * 4) +
        'a 4,4 0 0,1 4,4' +
        ' v ' + (8 * GRID_UNIT * multiplier - 2 * 4) +
        ' a 4,4 0 0,1 -4,4' +
        ' h ' + (-12 * GRID_UNIT * multiplier + 2 * 4) +
        'a 4,4 0 0,1 -4,-4 z';

      BlockSvg.INPUT_SHAPE_LEAF_WIDTH = 12 * GRID_UNIT * multiplier;
      BlockSvg.INPUT_SHAPE_LEAF =
        `M ${6 * GRID_UNIT * multiplier} 0
        l ${2 * GRID_UNIT * multiplier} 0
        a ${4 * GRID_UNIT * multiplier} ${4 * GRID_UNIT * multiplier} 0 0 1 ${4 * GRID_UNIT * multiplier} ${4 * GRID_UNIT * multiplier}
        l 0 ${2.4 * GRID_UNIT * multiplier}
        a ${1.6 * GRID_UNIT * multiplier} ${1.6 * GRID_UNIT * multiplier} 0 0 1 -${1.6 * GRID_UNIT * multiplier} ${1.6 * GRID_UNIT * multiplier}
        h -${4 * GRID_UNIT * multiplier}
        l -${2.4 * GRID_UNIT * multiplier} 0
        a ${4 * GRID_UNIT * multiplier} ${4 * GRID_UNIT * multiplier} 0 0 1 -${4 * GRID_UNIT * multiplier} -${4 * GRID_UNIT * multiplier}
        l 0 -${2.4 * GRID_UNIT * multiplier}
        a ${1.6 * GRID_UNIT * multiplier} ${1.6 * GRID_UNIT * multiplier} 0 0 1 ${1.6 * GRID_UNIT * multiplier} -${1.6 * GRID_UNIT * multiplier}
        z`;

      BlockSvg.INPUT_SHAPE_PLUS_WIDTH = 12 * GRID_UNIT * multiplier;
      BlockSvg.INPUT_SHAPE_PLUS =
        `M ${9 * GRID_UNIT * multiplier} 0
        a ${GRID_UNIT * multiplier} ${GRID_UNIT * multiplier} 0 0 1 ${GRID_UNIT * multiplier} ${GRID_UNIT * multiplier}
        l 0 2
        a ${GRID_UNIT * multiplier} ${GRID_UNIT * multiplier} 0 0 0 ${GRID_UNIT * multiplier} ${GRID_UNIT * multiplier}
        a ${GRID_UNIT * multiplier} ${GRID_UNIT * multiplier} 0 0 1 ${GRID_UNIT * multiplier} ${GRID_UNIT * multiplier}
        l 0 ${4 * (multiplier * multiplier)}
        a ${GRID_UNIT * multiplier} ${GRID_UNIT * multiplier} 0 0 1 ${-GRID_UNIT * multiplier} ${GRID_UNIT * multiplier}
        a ${GRID_UNIT * multiplier} ${GRID_UNIT * multiplier} 0 0 0 ${-GRID_UNIT * multiplier} ${GRID_UNIT * multiplier}
        l 0 2
        a ${GRID_UNIT * multiplier} ${GRID_UNIT * multiplier} 0 0 1 ${-GRID_UNIT * multiplier} ${GRID_UNIT * multiplier}
        h ${-6 * GRID_UNIT * multiplier}
        a ${GRID_UNIT * multiplier} ${GRID_UNIT * multiplier} 0 0 1 ${-GRID_UNIT * multiplier} ${-GRID_UNIT * multiplier}
        l 0 -2
        a ${GRID_UNIT * multiplier} ${GRID_UNIT * multiplier} 0 0 0 ${-GRID_UNIT * multiplier} ${-GRID_UNIT * multiplier}
        a ${GRID_UNIT * multiplier} ${GRID_UNIT * multiplier} 0 0 1 ${-GRID_UNIT * multiplier} ${-GRID_UNIT * multiplier}
        l 0 ${-4 * (multiplier * multiplier)}
        a ${GRID_UNIT * multiplier} ${GRID_UNIT * multiplier} 0 0 1 ${GRID_UNIT * multiplier} ${-GRID_UNIT * multiplier}
        a ${GRID_UNIT * multiplier} ${GRID_UNIT * multiplier} 0 0 0 ${GRID_UNIT * multiplier} ${-GRID_UNIT * multiplier}
        l 0 -2
        a ${GRID_UNIT * multiplier} ${GRID_UNIT * multiplier} 0 0 1 ${GRID_UNIT * multiplier} ${-GRID_UNIT * multiplier}
        z`;

      BlockSvg.INPUT_SHAPE_HEIGHT = 8 * GRID_UNIT * multiplier;
      BlockSvg.FIELD_HEIGHT = 8 * GRID_UNIT * multiplier; // NOTE: Determines string input heights
      BlockSvg.FIELD_WIDTH = 6 * GRID_UNIT * Math.min(multiplier, 1) + 10 * GRID_UNIT * Math.max(multiplier - 1, 0);
      BlockSvg.FIELD_DEFAULT_CORNER_RADIUS = 4 * GRID_UNIT * multiplier;
      BlockSvg.EDITABLE_FIELD_PADDING = 1.5 * GRID_UNIT * multiplier;
      BlockSvg.BOX_FIELD_PADDING = 2 * GRID_UNIT * multiplier;
      BlockSvg.DROPDOWN_ARROW_PADDING = 2 * GRID_UNIT * multiplier;
      BlockSvg.FIELD_WIDTH_MIN_EDIT = 8 * GRID_UNIT * multiplier;
      BlockSvg.INPUT_AND_FIELD_MIN_X = 12 * GRID_UNIT * multiplier;
      BlockSvg.INLINE_PADDING_Y = 1 * GRID_UNIT * multiplier; // For when reporters are inside reporters
      BlockSvg.SHAPE_IN_SHAPE_PADDING[1][0] = 5 * GRID_UNIT * multiplier;
      BlockSvg.SHAPE_IN_SHAPE_PADDING[1][2] = 5 * GRID_UNIT * multiplier;
      BlockSvg.SHAPE_IN_SHAPE_PADDING[1][3] = 5 * GRID_UNIT * multiplier;

      var originalDropdownObject = BlocklyInstance.FieldDropdown.prototype.positionArrow;
      BlocklyInstance.FieldDropdown.prototype.positionArrow = function (x) {
        this.arrowY_ = 11 * multiplier;
        return originalDropdownObject.call(this, x);
      };

      // Corner setting
      BlockSvg.CORNER_RADIUS = (1 * GRID_UNIT * cornerSize * 100) / 100;

      BlockSvg.TOP_LEFT_CORNER_START = "m 0," + BlockSvg.CORNER_RADIUS;

      BlockSvg.TOP_LEFT_CORNER =
        "A " + BlockSvg.CORNER_RADIUS + "," + BlockSvg.CORNER_RADIUS + " 0 0,1 " + BlockSvg.CORNER_RADIUS + ",0";

      BlockSvg.TOP_RIGHT_CORNER =
        "a " +
        BlockSvg.CORNER_RADIUS +
        "," +
        BlockSvg.CORNER_RADIUS +
        " 0 0,1 " +
        BlockSvg.CORNER_RADIUS +
        "," +
        BlockSvg.CORNER_RADIUS;

      BlockSvg.BOTTOM_RIGHT_CORNER =
        " a " +
        BlockSvg.CORNER_RADIUS +
        "," +
        BlockSvg.CORNER_RADIUS +
        " 0 0,1 -" +
        BlockSvg.CORNER_RADIUS +
        "," +
        BlockSvg.CORNER_RADIUS;

      BlockSvg.BOTTOM_LEFT_CORNER =
        "a " +
        BlockSvg.CORNER_RADIUS +
        "," +
        BlockSvg.CORNER_RADIUS +
        " 0 0,1 -" +
        BlockSvg.CORNER_RADIUS +
        ",-" +
        BlockSvg.CORNER_RADIUS;

      BlockSvg.INNER_TOP_LEFT_CORNER =
        " a " +
        BlockSvg.CORNER_RADIUS +
        "," +
        BlockSvg.CORNER_RADIUS +
        " 0 0,0 -" +
        BlockSvg.CORNER_RADIUS +
        "," +
        BlockSvg.CORNER_RADIUS;

      BlockSvg.INNER_BOTTOM_LEFT_CORNER =
        "a " +
        BlockSvg.CORNER_RADIUS +
        "," +
        BlockSvg.CORNER_RADIUS +
        " 0 0,0 " +
        BlockSvg.CORNER_RADIUS +
        "," +
        BlockSvg.CORNER_RADIUS;

      BlockSvg.TOP_RIGHT_CORNER_DEFINE_HAT =
        "a " +
        BlockSvg.DEFINE_HAT_CORNER_RADIUS +
        "," +
        BlockSvg.DEFINE_HAT_CORNER_RADIUS +
        " 0 0,1 " +
        BlockSvg.DEFINE_HAT_CORNER_RADIUS +
        "," +
        BlockSvg.DEFINE_HAT_CORNER_RADIUS +
        " v " +
        (1 * GRID_UNIT - BlockSvg.CORNER_RADIUS);

      BlockSvg.STATEMENT_INPUT_INNER_SPACE = 2.8 * GRID_UNIT - 0.9 * GRID_UNIT * cornerSize;

      BlocklyInstance.FieldImage.prototype.init = function (...args) {
        this.width_ *= iconSize;
        this.height_ *= iconSize;
        this.size_.width *= iconSize;
        this.size_.height *= iconSize;
        ogFieldImageInit.call(this, ...args);
      }
    }

    function applyAndUpdate(...args) {
      applyChanges(...args);
      updateAllBlocks();
    }

    addon.settings.addEventListener("change", () => applyAndUpdate());

    addon.self.addEventListener("disabled", () => {
      // Scratch 3.0 blocks
      applyAndUpdate(100, 100, 100, 100);
    });

    addon.self.addEventListener("reenabled", () => applyAndUpdate());

    applyAndUpdate();

    const og_custom_shape_register = BlockSvg.registerCustomShape;
    BlockSvg.registerCustomShape = function(name, shape) {
        const multiplier = cached_scalers.multiplier;
        shape.ogEmptySize = shape.emptyInputWidth;
        shape.ogEmptyPath = shape.emptyInputPath;
        shape.emptyInputWidth = shape.ogEmptySize * multiplier;
        shape.emptyInputPath  = scalePathXY(shape.ogEmptyPath, multiplier, multiplier);
        if (shape.emptyInputPath[0] !== "M" && shape.emptyInputPath[0] !== "m")
            shape.emptyInputPath = "M" + shape.emptyInputPath;

        og_custom_shape_register(name, shape);
    };
    const og_custom_notch_register = BlockSvg.registerCustomNotch;
    BlockSvg.registerCustomNotch = function(name, notch) {
        const adjustedNotchSize = cached_scalers.adjustedNotchSize;
        const notchSize = cached_scalers.notchSize;

        og_custom_notch_register(name, notch);

        let registered_notch = BlockSvg.CUSTOM_NOTCHES.get(name);

        registered_notch.ogLeft  = registered_notch.left;
        registered_notch.ogRight = registered_notch.right;
        registered_notch.left  = scalePathXY(registered_notch.ogLeft,  adjustedNotchSize, notchSize);
        registered_notch.right = scalePathXY(registered_notch.ogRight, adjustedNotchSize, notchSize);
    };

  })(window.Blockly);
}
