/*
 * Percussion CMS installer image-crop glue (first-party).
 *
 * Drives the crop-selection contract for the rx_ImageCroppingControl editor
 * control on the maintained cropperjs v1 line (npm `cropperjs@1.6.2`, MIT;
 * issue #7575, plan #7501 — replaces EOL Jcrop 0.9.12).
 *
 * Server contract (frozen — the ImageEditorWizard / ImageResizeManager
 * boundary reads these keys): the hidden `{param}` field carries
 * `JSON.stringify({x, y, w, h[, resize_w, resize_h]})`. cropperjs reports
 * the selection natively as `{x, y, width, height}`; the width/height ->
 * w/h translation happens at this `JSON.stringify` boundary so the server
 * keys never change.
 */
var cropper_api_controls = {};
// Issue #7598: explicit-selection gate per control. An empty control must
// not acquire a crop on a responsive redraw — after ready, a resize
// re-renders the canvas and Cropper emits another crop event for the
// default rectangle. The map below tracks which controls hold an explicit
// selection (restored value, user drag, or accepted manual edit); the crop
// handler posts only for those. Keyed by target alongside
// cropper_api_controls and reset on every bind.
var cropper_selection_active = {};

function on_change_update(data, target) {
  // cropperjs `crop` event detail (and getData()) uses width/height where
  // the server contract uses w/h — translate here. Round the top-left
  // corner and the bottom-right endpoint (cropperjs getData(true) semantics)
  // instead of each dimension independently, so a selection touching the
  // right/bottom edge never posts a rectangle past the image boundary
  // (the server passes it straight to BufferedImage.getSubimage()).
  var width = data.width !== undefined ? data.width : data.w;
  var height = data.height !== undefined ? data.height : data.h;
  var x = Math.round(data.x);
  var y = Math.round(data.y);
  var w = Math.round(data.x + width) - x;
  var h = Math.round(data.y + height) - y;
  var json_values = {
    x: x,
    y: y,
    w: w,
    h: h,
  };
  $("input[name='" + target + "_x']").val(x);
  $("input[name='" + target + "_y']").val(y);
  $("input[name='" + target + "_w']").val(w);
  $("input[name='" + target + "_h']").val(h);
  resize_w = $("input[name='" + target + "_resize_w']").val();
  resize_h = $("input[name='" + target + "_resize_h']").val();
  if (resize_h.length != 0) {
    json_values["resize_w"] = parseInt(resize_w);
  }
  if (resize_w.length != 0) {
    json_values["resize_h"] = parseInt(resize_h);
  }
  $("input[name='" + target + "']").val(JSON.stringify(json_values));
}

function bind_cropper(target) {
  var json_values = null;
  try {
    json_values = JSON.parse($("input[name='" + target + "']").val());
    $("input[name='" + target + "_x']").val(json_values["x"]);
    $("input[name='" + target + "_y']").val(json_values["y"]);
    $("input[name='" + target + "_w']").val(json_values["w"]);
    $("input[name='" + target + "_h']").val(json_values["h"]);
    if (json_values["resize_w"]) {
      $("input[name='" + target + "_resize_w']").val(json_values["resize_w"]);
    }
    if (json_values["resize_h"]) {
      $("input[name='" + target + "_resize_h']").val(json_values["resize_h"]);
    }
  } catch (e) {
    //ignore
  }
  var img = $("#" + target + " > img").get(0);
  // Until ready fires, the only crop event is the autoCrop init selection:
  // on an empty control that box is cosmetic (Jcrop's no-preselect init
  // posted nothing), so suppress it and keep the hidden field empty until
  // the user acts. A stored selection sets json_values, posts from the
  // start, and restores in ready.
  //
  // Issue #7598: the readyFired guard above stops covering the control once
  // ready fires — a later resize re-renders the canvas and Cropper emits a
  // crop event for the default rectangle, which would post a crop the user
  // never selected. Empty controls therefore start with no crop box at all
  // (autoCrop: false, Jcrop no-preselect parity) and post only after an
  // explicit selection: a restored value (active from the start), a user
  // drag (cropstart), or an accepted manual edit (activate_cropper).
  var readyFired = false;
  cropper_selection_active[target] = json_values != null;
  var cropper = new Cropper(img, {
    // Keep the selection inside the source image: Jcrop selections never
    // left the image, and the server passes the rectangle straight to
    // BufferedImage.getSubimage(), which rejects out-of-bounds input.
    viewMode: 1,
    // No initial crop box on an empty control: there is nothing to redraw
    // on resize, and setData stays a no-op until activate_cropper (or a
    // user drag) explicitly shows the box.
    autoCrop: json_values != null,
    cropstart: function () {
      cropper_selection_active[target] = true;
    },
    crop: function (e) {
      if (!readyFired && json_values == null) {
        return;
      }
      if (!cropper_selection_active[target]) {
        return;
      }
      // A click without a drag, or a pinch-zoom, fires cropstart but creates
      // no crop box; Cropper then reports an empty (0 x 0) rectangle. That
      // is never a real selection — the server passes the rect straight to
      // BufferedImage.getSubimage(), which rejects empty input — so ignore
      // it and keep the control unselected. (The crop-event detail always
      // uses the cropperjs width/height shape; an absent size fails the
      // same comparison.)
      if (!(e.detail.width > 0 && e.detail.height > 0)) {
        return;
      }
      on_change_update(e.detail, target);
    },
    ready: function () {
      readyFired = true;
      // Restore the stored selection once the image is loaded; malformed
      // JSON falls back to the empty-crop init above (no preselect).
      if (json_values != null) {
        cropper.setData({
          x: json_values.x,
          y: json_values.y,
          width: json_values.w,
          height: json_values.h,
        });
      }
    },
  });
  cropper_api_controls[target] = cropper;
}

// Issue #7598: explicitly activate cropping for a control that started
// empty (manual-input path). With autoCrop disabled, setData is a no-op
// until the crop box exists, so show it first (crop() is a no-op when the
// box is already shown), then mark the selection explicit so subsequent
// crop events post.
function activate_cropper(target) {
  var cropper = cropper_api_controls[target];
  if (cropper) {
    cropper.crop();
  }
  cropper_selection_active[target] = true;
}

function init_edit_crop_control(obj, read_only) {
  var object_name = obj.name.replace("_hash", "_crop");
  var full =
    location.protocol +
    "//" +
    location.hostname +
    (location.port ? ":" + location.port : "");
  var image_path = full + "/Rhythmyx/assembly/aa?widget=hf&hash=" + obj.value;

  var target_items = $("input[name^='" + object_name + "']");
  var initialized = [];
  for (var j = 0; j < target_items.length; j++) {
    if ($.inArray(target_items[j].name, initialized) == -1) {
      var img = $('<img class="crop_image" />');
      img.attr("alt", image_path);
      img.attr("src", image_path);
      $("#" + target_items[j].name).html(img);
      bind_cropper(target_items[j].name);
      initialized.push(target_items[j].name);
    }
  }
}

function init_crop_controls() {
  var images_bound = $("input[name$='_hash']");
  var initialized = [];
  for (var k = 0; k < images_bound.length; k++) {
    if ($.inArray(images_bound[k].name, initialized) == -1) {
      init_edit_crop_control(images_bound[k]);
      initialized.push(images_bound[k].name);
    }
  }
}

$(document).ready(function () {
  init_crop_controls();

  $(".image_cropper_inputs input").change(function (e) {
    var target = $(this).parent().attr("data-param-name");

    var x = parseInt($("input[name='" + target + "_x']").val());
    var y = parseInt($("input[name='" + target + "_y']").val());
    var w = parseInt($("input[name='" + target + "_w']").val());
    var h = parseInt($("input[name='" + target + "_h']").val());

    activate_cropper(target);
    cropper_api_controls[target].setData({
      x: x,
      y: y,
      width: w,
      height: h,
    });
  });
});
