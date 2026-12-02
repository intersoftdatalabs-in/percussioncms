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
  var readyFired = false;
  var cropper = new Cropper(img, {
    // Keep the selection inside the source image: Jcrop selections never
    // left the image, and the server passes the rectangle straight to
    // BufferedImage.getSubimage(), which rejects out-of-bounds input.
    viewMode: 1,
    crop: function (e) {
      if (!readyFired && json_values == null) {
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

    cropper_api_controls[target].setData({
      x: x,
      y: y,
      width: w,
      height: h,
    });
  });
});
